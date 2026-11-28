//! Approval escalation: the agent may ASK to move more than its autonomous limit
//! (up to `approval_limit`); tokens move only when the owner approves on-chain.

use anchor_lang::prelude::*;
use anchor_spl::token::{Mint, Token, TokenAccount};
use relay_policies::{current_window, SpendState};

use super::shared::{check_agent, require_purpose, transfer_from_vault, AgentRequest};
use crate::{constants::*, errors::RelayError, events::*, state::*};

// ---------------------------------------------------------------- request_transfer (agent)

#[derive(Accounts)]
pub struct RequestTransfer<'info> {
    pub agent: Signer<'info>,
    /// Pays the request's rent (refunded when it is approved or denied).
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
        has_one = execution_account,
        has_one = agent_authorization,
        has_one = mint,
        seeds = [POLICY_SEED, agent_authorization.key().as_ref(), mint.key().as_ref()],
        bump = execution_policy.bump,
    )]
    pub execution_policy: Box<Account<'info, ExecutionPolicy>>,
    #[account(
        has_one = execution_account,
        has_one = mint,
        seeds = [VAULT_SEED, execution_account.key().as_ref(), mint.key().as_ref()],
        bump = vault.bump,
    )]
    pub vault: Box<Account<'info, VaultAccount>>,
    pub mint: Box<Account<'info, Mint>>,
    #[account(address = vault.token_account)]
    pub vault_token_account: Box<Account<'info, TokenAccount>>,
    #[account(token::mint = mint)]
    pub destination: Box<Account<'info, TokenAccount>>,
    #[account(
        init,
        payer = payer,
        space = 8 + ExecutionRequest::INIT_SPACE,
        seeds = [REQUEST_SEED, agent_authorization.key().as_ref(), &agent_authorization.next_nonce.to_le_bytes()],
        bump,
    )]
    pub execution_request: Box<Account<'info, ExecutionRequest>>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[allow(clippy::too_many_arguments)]
pub fn request_transfer(
    ctx: Context<RequestTransfer>,
    amount: u64,
    nonce: u64,
    request_id: [u8; 16],
    purpose: [u8; PURPOSE_LEN],
    intent_hash: [u8; 32],
    ttl_seconds: u32,
) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    require_purpose(&purpose)?;
    require!(
        (MIN_REQUEST_TTL..=MAX_REQUEST_TTL).contains(&ttl_seconds),
        RelayError::InvalidRequestTtl
    );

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
    require!(amount > 0, RelayError::ZeroAmount);
    require!(a.execution_policy.approval_limit != 0, RelayError::EscalationDisabled);
    require!(amount <= a.execution_policy.approval_limit, RelayError::ExceedsApprovalLimit);

    let expires_at = now
        .checked_add(ttl_seconds as i64)
        .ok_or(RelayError::ArithmeticOverflow)?;
    let request = ExecutionRequest {
        version: ACCOUNT_VERSION,
        bump: ctx.bumps.execution_request,
        execution_account: a.execution_account.key(),
        agent_authorization: a.agent_authorization.key(),
        agent: a.agent.key(),
        nonce,
        request_id,
        mint: a.mint.key(),
        destination: a.destination.key(),
        recipient_owner: a.destination.owner,
        amount,
        purpose,
        intent_hash,
        created_at: now,
        expires_at,
        rent_payer: a.payer.key(),
    };
    let request_key = a.execution_request.key();

    emit!(ExecutionRequested {
        execution_account: request.execution_account,
        agent: request.agent,
        request: request_key,
        nonce,
        request_id,
        mint: request.mint,
        destination: request.destination,
        amount,
        purpose,
        expires_at,
    });

    let auth = &mut ctx.accounts.agent_authorization;
    auth.next_nonce = auth.next_nonce.checked_add(1).ok_or(RelayError::ArithmeticOverflow)?;
    let r: &mut ExecutionRequest = &mut ctx.accounts.execution_request;
    *r = request;
    Ok(())
}

// ---------------------------------------------------------------- approve_request (owner)

#[derive(Accounts)]
pub struct ApproveRequest<'info> {
    /// The owner approves and pays the transaction record's rent.
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(
        has_one = owner @ RelayError::NotOwner,
        seeds = [EXECUTION_ACCOUNT_SEED, execution_account.creator.as_ref(), &execution_account.account_id.to_le_bytes()],
        bump = execution_account.bump,
    )]
    pub execution_account: Box<Account<'info, ExecutionAccount>>,
    #[account(
        has_one = execution_account,
        seeds = [AGENT_SEED, execution_account.key().as_ref(), agent_authorization.agent.as_ref()],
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
    #[account(
        mut,
        address = execution_request.destination @ RelayError::RequestMismatch,
        token::mint = mint,
    )]
    pub destination: Box<Account<'info, TokenAccount>>,
    #[account(
        mut,
        has_one = execution_account,
        has_one = agent_authorization,
        has_one = mint @ RelayError::RequestMismatch,
        has_one = rent_payer,
        close = rent_payer,
        seeds = [REQUEST_SEED, agent_authorization.key().as_ref(), &execution_request.nonce.to_le_bytes()],
        bump = execution_request.bump,
    )]
    pub execution_request: Box<Account<'info, ExecutionRequest>>,
    #[account(
        init,
        payer = owner,
        space = 8 + TransactionRecord::INIT_SPACE,
        seeds = [RECORD_SEED, agent_authorization.key().as_ref(), &execution_request.nonce.to_le_bytes()],
        bump,
    )]
    pub transaction_record: Box<Account<'info, TransactionRecord>>,
    /// CHECK: equals `execution_request.rent_payer` (enforced by `has_one`); only receives lamports.
    #[account(mut)]
    pub rent_payer: UncheckedAccount<'info>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

/// Executes an escalated request. Re-checks everything that could have changed since it was
/// created: account active, agent active and unexpired, recipient still approved, request
/// unexpired, balance. The owner's approval replaces the agent's per-tx and daily limits for
/// this one transfer; the amount is still added to the agent's spent-in-window, and the
/// circuit breaker (which watches autonomous spending) does not count it.
pub fn approve_request(ctx: Context<ApproveRequest>) -> Result<()> {
    let clock = Clock::get()?;
    let now = clock.unix_timestamp;
    let a = &ctx.accounts;
    let req = &a.execution_request;

    require!(a.execution_account.status == AccountStatus::Active, RelayError::AccountSuspended);
    require!(a.agent_authorization.status == AgentStatus::Active, RelayError::AgentRevoked);
    require!(
        !relay_policies::is_expired(a.agent_authorization.expires_at, now),
        RelayError::AgentExpired
    );
    require!(now < req.expires_at, RelayError::RequestExpired);
    require!(a.vault.enabled, RelayError::AssetDisabled);
    require!(
        a.mint.decimals == a.execution_policy.decimals && a.mint.decimals == a.vault.decimals,
        RelayError::DecimalsMismatch
    );
    require!(a.destination.key() != a.vault_token_account.key(), RelayError::InvalidDestination);
    require!(
        a.agent_authorization.approved_recipients.contains(&a.destination.owner),
        RelayError::RecipientNotApproved
    );
    let amount = req.amount;
    require!(a.vault_token_account.amount >= amount, RelayError::InsufficientVaultBalance);

    transfer_from_vault(
        &a.execution_account,
        a.vault_token_account.to_account_info(),
        a.mint.to_account_info(),
        a.destination.to_account_info(),
        amount,
        a.mint.decimals,
    )?;

    let record = TransactionRecord {
        version: ACCOUNT_VERSION,
        bump: ctx.bumps.transaction_record,
        execution_account: req.execution_account,
        agent_authorization: req.agent_authorization,
        agent: req.agent,
        nonce: req.nonce,
        request_id: req.request_id,
        target_program: Token::id(),
        operation: OPERATION_TRANSFER,
        mint: req.mint,
        destination: req.destination,
        recipient_owner: req.recipient_owner,
        amount,
        slot: clock.slot,
        timestamp: now,
        rent_payer: a.owner.key(),
        outcome: OUTCOME_APPROVED_BY_OWNER,
        purpose: req.purpose,
        intent_hash: req.intent_hash,
    };
    let resolved = ExecutionRequestResolved {
        execution_account: req.execution_account,
        agent: req.agent,
        request: req.key(),
        nonce: req.nonce,
        approved: true,
        by: a.owner.key(),
    };
    let executed = TransferExecuted {
        execution_account: req.execution_account,
        agent: req.agent,
        nonce: req.nonce,
        request_id: req.request_id,
        mint: req.mint,
        destination: req.destination,
        recipient_owner: req.recipient_owner,
        amount,
        spent_in_window: 0, // set below
        record: a.transaction_record.key(),
        purpose: req.purpose,
        intent_hash: req.intent_hash,
    };

    let policy = &mut ctx.accounts.execution_policy;
    let window = current_window(
        SpendState { window_start: policy.window_start, spent_in_window: policy.spent_in_window },
        now,
    );
    policy.window_start = window.window_start;
    policy.spent_in_window = window.spent_in_window.saturating_add(amount);
    policy.lifetime_spent = policy
        .lifetime_spent
        .checked_add(amount as u128)
        .ok_or(RelayError::ArithmeticOverflow)?;
    policy.tx_count = policy.tx_count.checked_add(1).ok_or(RelayError::ArithmeticOverflow)?;
    let spent_in_window = policy.spent_in_window;

    let vault = &mut ctx.accounts.vault;
    vault.total_executed = vault
        .total_executed
        .checked_add(amount as u128)
        .ok_or(RelayError::ArithmeticOverflow)?;

    let r: &mut TransactionRecord = &mut ctx.accounts.transaction_record;
    *r = record;

    emit!(resolved);
    emit!(TransferExecuted { spent_in_window, ..executed });
    Ok(())
}

// ---------------------------------------------------------------- deny_request (owner or guardian)

#[derive(Accounts)]
pub struct DenyRequest<'info> {
    pub authority: Signer<'info>,
    #[account(
        constraint = execution_account.is_owner_or_guardian(&authority.key()) @ RelayError::NotOwnerOrGuardian,
        seeds = [EXECUTION_ACCOUNT_SEED, execution_account.creator.as_ref(), &execution_account.account_id.to_le_bytes()],
        bump = execution_account.bump,
    )]
    pub execution_account: Account<'info, ExecutionAccount>,
    #[account(
        mut,
        has_one = execution_account,
        has_one = rent_payer,
        close = rent_payer,
        seeds = [REQUEST_SEED, execution_request.agent_authorization.as_ref(), &execution_request.nonce.to_le_bytes()],
        bump = execution_request.bump,
    )]
    pub execution_request: Account<'info, ExecutionRequest>,
    /// CHECK: equals `execution_request.rent_payer` (enforced by `has_one`); only receives lamports.
    #[account(mut)]
    pub rent_payer: UncheckedAccount<'info>,
}

/// Denies (or cleans up an expired) request. No tokens move; rent returns to the payer.
pub fn deny_request(ctx: Context<DenyRequest>) -> Result<()> {
    let req = &ctx.accounts.execution_request;
    emit!(ExecutionRequestResolved {
        execution_account: req.execution_account,
        agent: req.agent,
        request: req.key(),
        nonce: req.nonce,
        approved: false,
        by: ctx.accounts.authority.key(),
    });
    Ok(())
}
