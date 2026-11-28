//! Agent execution through the built-in `spl-token-transfer@1.0.0` adapter.
//!
//! This is the security-critical path. Every check below is enforced on-chain; any failure
//! aborts the whole transaction. The order matches `docs/architecture/ARCHITECTURE.md` §5.

use anchor_lang::prelude::*;
use anchor_spl::token::{self, Mint, Token, TokenAccount, TransferChecked};
use relay_policies::{authorize_spend, is_expired, ops, SpendLimits, SpendState};

use crate::{constants::*, errors::RelayError, events::*, state::*};

#[derive(Accounts)]
pub struct ExecuteTransfer<'info> {
    /// The authorized agent key.
    pub agent: Signer<'info>,
    /// Pays the transaction record's rent. Can be the agent itself or a relayer.
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(
        seeds = [EXECUTION_ACCOUNT_SEED, execution_account.creator.as_ref(), &execution_account.account_id.to_le_bytes()],
        bump = execution_account.bump,
    )]
    pub execution_account: Box<Account<'info, ExecutionAccount>>,
    #[account(
        mut,
        has_one = execution_account,
        has_one = agent,
        seeds = [AGENT_SEED, execution_account.key().as_ref(), agent.key().as_ref()],
        bump = agent_authorization.bump,
    )]
    pub agent_authorization: Box<Account<'info, AgentAuthorization>>,
    #[account(
        mut,
        has_one = execution_account,
        has_one = agent_authorization,
        has_one = mint,
        seeds = [POLICY_SEED, agent_authorization.key().as_ref(), mint.key().as_ref()],
        bump = execution_policy.bump,
    )]
    pub execution_policy: Box<Account<'info, ExecutionPolicy>>,
    #[account(
        mut,
        has_one = execution_account,
        has_one = mint,
        seeds = [VAULT_SEED, execution_account.key().as_ref(), mint.key().as_ref()],
        bump = vault.bump,
    )]
    pub vault: Box<Account<'info, VaultAccount>>,
    pub mint: Box<Account<'info, Mint>>,
    #[account(
        mut,
        address = vault.token_account,
        token::mint = mint,
        token::authority = execution_account,
    )]
    pub vault_token_account: Box<Account<'info, TokenAccount>>,
    #[account(mut, token::mint = mint)]
    pub destination: Box<Account<'info, TokenAccount>>,
    /// Seeded by the agent's CURRENT `next_nonce`, so the address is unique per execution and
    /// a replayed nonce fails the explicit `InvalidNonce` check rather than an init collision.
    #[account(
        init,
        payer = payer,
        space = 8 + TransactionRecord::INIT_SPACE,
        seeds = [RECORD_SEED, agent_authorization.key().as_ref(), &agent_authorization.next_nonce.to_le_bytes()],
        bump,
    )]
    pub transaction_record: Box<Account<'info, TransactionRecord>>,
    /// Fixed target program. `Program<Token>` rejects any substitute.
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

pub fn execute_transfer(
    ctx: Context<ExecuteTransfer>,
    amount: u64,
    nonce: u64,
    request_id: [u8; 16],
) -> Result<()> {
    let clock = Clock::get()?;
    let now = clock.unix_timestamp;
    let a = &ctx.accounts;

    // 1. Account and agent status.
    require!(a.execution_account.status == AccountStatus::Active, RelayError::AccountSuspended);
    let auth = &a.agent_authorization;
    require!(auth.status == AgentStatus::Active, RelayError::AgentRevoked);
    require!(!is_expired(auth.expires_at, now), RelayError::AgentExpired);

    // 2. Operation and target program.
    require!(ops::has(auth.allowed_ops, ops::TRANSFER), RelayError::OperationNotPermitted);
    require!(
        auth.approved_programs.contains(&a.token_program.key()),
        RelayError::ProgramNotApproved
    );

    // 3. Replay protection.
    require!(nonce == auth.next_nonce, RelayError::InvalidNonce);

    // 4. Asset.
    require!(a.vault.enabled, RelayError::AssetDisabled);
    require!(
        a.mint.decimals == a.execution_policy.decimals && a.mint.decimals == a.vault.decimals,
        RelayError::DecimalsMismatch
    );

    // 5. Destination.
    let destination_key = a.destination.key();
    let recipient_owner = a.destination.owner;
    require!(destination_key != a.vault_token_account.key(), RelayError::InvalidDestination);
    require!(
        auth.approved_recipients.contains(&recipient_owner),
        RelayError::RecipientNotApproved
    );

    // 6. Spending limits (shared logic in relay-policies).
    let policy = &a.execution_policy;
    let next = authorize_spend(
        SpendLimits { max_per_tx: policy.max_per_tx, daily_limit: policy.daily_limit },
        SpendState { window_start: policy.window_start, spent_in_window: policy.spent_in_window },
        now,
        amount,
    )
    .map_err(|e| error!(RelayError::from(e)))?;

    // 7. Balance.
    require!(a.vault_token_account.amount >= amount, RelayError::InsufficientVaultBalance);

    // 8. Execute: CPI into SPL Token, signed by the Execution Account PDA.
    let ea = &a.execution_account;
    let id = ea.account_id.to_le_bytes();
    let bump = [ea.bump];
    let seeds: &[&[u8]] = &[EXECUTION_ACCOUNT_SEED, ea.creator.as_ref(), &id, &bump];
    token::transfer_checked(
        CpiContext::new_with_signer(
            Token::id(),
            TransferChecked {
                from: a.vault_token_account.to_account_info(),
                mint: a.mint.to_account_info(),
                to: a.destination.to_account_info(),
                authority: a.execution_account.to_account_info(),
            },
            &[seeds],
        ),
        amount,
        a.mint.decimals,
    )?;

    // 9. Commit state.
    let ea_key = a.execution_account.key();
    let agent_key = a.agent.key();
    let auth_key = a.agent_authorization.key();
    let mint_key = a.mint.key();
    let payer_key = a.payer.key();
    let record_key = a.transaction_record.key();

    let policy = &mut ctx.accounts.execution_policy;
    policy.window_start = next.window_start;
    policy.spent_in_window = next.spent_in_window;
    policy.lifetime_spent = policy
        .lifetime_spent
        .checked_add(amount as u128)
        .ok_or(RelayError::ArithmeticOverflow)?;
    policy.tx_count = policy.tx_count.checked_add(1).ok_or(RelayError::ArithmeticOverflow)?;

    let auth = &mut ctx.accounts.agent_authorization;
    auth.next_nonce = auth.next_nonce.checked_add(1).ok_or(RelayError::ArithmeticOverflow)?;
    auth.last_executed_at = now;

    let vault = &mut ctx.accounts.vault;
    vault.total_executed = vault
        .total_executed
        .checked_add(amount as u128)
        .ok_or(RelayError::ArithmeticOverflow)?;

    let record = &mut ctx.accounts.transaction_record;
    record.version = ACCOUNT_VERSION;
    record.bump = ctx.bumps.transaction_record;
    record.execution_account = ea_key;
    record.agent_authorization = auth_key;
    record.agent = agent_key;
    record.nonce = nonce;
    record.request_id = request_id;
    record.target_program = Token::id();
    record.operation = OPERATION_TRANSFER;
    record.mint = mint_key;
    record.destination = destination_key;
    record.recipient_owner = recipient_owner;
    record.amount = amount;
    record.slot = clock.slot;
    record.timestamp = now;
    record.rent_payer = payer_key;

    emit!(TransferExecuted {
        execution_account: ea_key,
        agent: agent_key,
        nonce,
        request_id,
        mint: mint_key,
        destination: destination_key,
        recipient_owner,
        amount,
        spent_in_window: next.spent_in_window,
        record: record_key,
    });
    Ok(())
}
