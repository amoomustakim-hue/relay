//! Agent execution through the built-in `spl-token-transfer@1.0.0` adapter.
//!
//! This is the security-critical path. Every check is enforced on-chain; any rejection aborts
//! the whole transaction. The one exception is the circuit breaker: tripping it must PERSIST
//! (freeze the account), so that path returns success with no tokens moved and a
//! `TransactionRecord` whose `outcome` is `OUTCOME_BLOCKED_BY_BREAKER`. Clients must read the
//! record or the `CircuitBreakerTripped` event, not just the transaction status.

use anchor_lang::prelude::*;
use anchor_spl::token::{Mint, Token, TokenAccount};
use relay_policies::{authorize_spend, breaker_check, BreakerDecision, SpendLimits, SpendState};

use super::shared::{check_agent, require_purpose, transfer_from_vault, AgentRequest};
use crate::{constants::*, errors::RelayError, events::*, state::*};

#[derive(Accounts)]
pub struct ExecuteTransfer<'info> {
    /// The authorized agent key.
    pub agent: Signer<'info>,
    /// Pays the transaction record's rent. Can be the agent itself or a relayer.
    #[account(mut)]
    pub payer: Signer<'info>,
    /// Mutable only so the circuit breaker can suspend it.
    #[account(
        mut,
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
    purpose: [u8; PURPOSE_LEN],
    intent_hash: [u8; 32],
) -> Result<()> {
    let clock = Clock::get()?;
    let now = clock.unix_timestamp;
    require_purpose(&purpose)?;

    let a = &ctx.accounts;
    check_agent(&AgentRequest {
        execution_account: &a.execution_account,
        auth: &a.agent_authorization,
        policy: &a.execution_policy,
        vault: &a.vault,
        mint_decimals: a.mint.decimals,
        vault_token_account: a.vault_token_account.key(),
        destination: a.destination.key(),
        recipient_owner: a.destination.owner,
        token_program: a.token_program.key(),
        nonce,
        now,
    })?;

    // Agent's own limits (shared logic in relay-policies).
    let policy = &a.execution_policy;
    let next = authorize_spend(
        SpendLimits { max_per_tx: policy.max_per_tx, daily_limit: policy.daily_limit },
        SpendState { window_start: policy.window_start, spent_in_window: policy.spent_in_window },
        now,
        amount,
    )
    .map_err(|e| error!(RelayError::from(e)))?;

    // Account-wide circuit breaker for this mint (all agents combined).
    let vault = &a.vault;
    let breaker = breaker_check(
        vault.breaker_limit,
        SpendState { window_start: vault.breaker_window_start, spent_in_window: vault.breaker_spent },
        now,
        amount,
    );

    let ea_key = a.execution_account.key();
    let agent_key = a.agent.key();
    let auth_key = a.agent_authorization.key();
    let mint_key = a.mint.key();
    let destination_key = a.destination.key();
    let recipient_owner = a.destination.owner;
    let payer_key = a.payer.key();
    let record_key = a.transaction_record.key();
    let record_bump = ctx.bumps.transaction_record;
    let breaker_limit = vault.breaker_limit;
    let breaker_spent = vault.breaker_spent;

    let mut record = TransactionRecord {
        version: ACCOUNT_VERSION,
        bump: record_bump,
        execution_account: ea_key,
        agent_authorization: auth_key,
        agent: agent_key,
        nonce,
        request_id,
        target_program: Token::id(),
        operation: OPERATION_TRANSFER,
        mint: mint_key,
        destination: destination_key,
        recipient_owner,
        amount,
        slot: clock.slot,
        timestamp: now,
        rent_payer: payer_key,
        outcome: OUTCOME_EXECUTED,
        purpose,
        intent_hash,
    };

    if breaker == BreakerDecision::Tripped {
        // Fail closed: freeze the whole account, consume the nonce, move nothing.
        let ea = &mut ctx.accounts.execution_account;
        ea.status = AccountStatus::Suspended;
        ea.updated_at = now;
        let auth = &mut ctx.accounts.agent_authorization;
        auth.next_nonce = auth.next_nonce.checked_add(1).ok_or(RelayError::ArithmeticOverflow)?;
        record.outcome = OUTCOME_BLOCKED_BY_BREAKER;
        let r: &mut TransactionRecord = &mut ctx.accounts.transaction_record;
        *r = record;

        emit!(CircuitBreakerTripped {
            execution_account: ea_key,
            mint: mint_key,
            agent: agent_key,
            attempted_amount: amount,
            spent_in_window: breaker_spent,
            limit: breaker_limit,
            record: record_key,
        });
        emit!(AccountStatusChanged { execution_account: ea_key, suspended: true, by: crate::ID });
        return Ok(());
    }

    require!(a.vault_token_account.amount >= amount, RelayError::InsufficientVaultBalance);

    // Execute: CPI into SPL Token, signed by the Execution Account PDA.
    transfer_from_vault(
        &a.execution_account,
        a.vault_token_account.to_account_info(),
        a.mint.to_account_info(),
        a.destination.to_account_info(),
        amount,
        a.mint.decimals,
    )?;

    // Commit state.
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
    if let BreakerDecision::Allowed(s) = breaker {
        vault.breaker_window_start = s.window_start;
        vault.breaker_spent = s.spent_in_window;
    }

    let r: &mut TransactionRecord = &mut ctx.accounts.transaction_record;
    *r = record;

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
        purpose,
        intent_hash,
    });
    Ok(())
}
