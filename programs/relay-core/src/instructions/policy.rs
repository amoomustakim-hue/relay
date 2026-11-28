//! Per-agent, per-mint spending policies.

use anchor_lang::prelude::*;
use anchor_spl::token::Mint;
use relay_policies::{validate_approval_limit, SpendLimits};

use crate::{constants::*, errors::RelayError, events::*, state::*};

fn validate_limits(max_per_tx: u64, daily_limit: u64, approval_limit: u64) -> Result<()> {
    SpendLimits { max_per_tx, daily_limit }
        .validate()
        .and_then(|_| validate_approval_limit(max_per_tx, approval_limit))
        .map_err(|e| error!(RelayError::from(e)))
}

#[derive(Accounts)]
pub struct ConfigurePolicy<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(
        has_one = owner @ RelayError::NotOwner,
        seeds = [EXECUTION_ACCOUNT_SEED, execution_account.creator.as_ref(), &execution_account.account_id.to_le_bytes()],
        bump = execution_account.bump,
    )]
    pub execution_account: Account<'info, ExecutionAccount>,
    #[account(
        has_one = execution_account,
        constraint = agent_authorization.status == AgentStatus::Active @ RelayError::AgentRevoked,
        seeds = [AGENT_SEED, execution_account.key().as_ref(), agent_authorization.agent.as_ref()],
        bump = agent_authorization.bump,
    )]
    pub agent_authorization: Account<'info, AgentAuthorization>,
    /// The mint must already be registered as a vault asset on this account.
    #[account(
        has_one = execution_account,
        has_one = mint,
        seeds = [VAULT_SEED, execution_account.key().as_ref(), mint.key().as_ref()],
        bump = vault.bump,
    )]
    pub vault: Account<'info, VaultAccount>,
    pub mint: Account<'info, Mint>,
    #[account(
        init,
        payer = owner,
        space = 8 + ExecutionPolicy::INIT_SPACE,
        seeds = [POLICY_SEED, agent_authorization.key().as_ref(), mint.key().as_ref()],
        bump,
    )]
    pub execution_policy: Account<'info, ExecutionPolicy>,
    pub system_program: Program<'info, System>,
}

pub fn configure_policy(
    ctx: Context<ConfigurePolicy>,
    max_per_tx: u64,
    daily_limit: u64,
    approval_limit: u64,
) -> Result<()> {
    validate_limits(max_per_tx, daily_limit, approval_limit)?;
    require!(
        ctx.accounts.mint.decimals == ctx.accounts.vault.decimals,
        RelayError::DecimalsMismatch
    );
    let p = &mut ctx.accounts.execution_policy;
    p.version = ACCOUNT_VERSION;
    p.bump = ctx.bumps.execution_policy;
    p.execution_account = ctx.accounts.execution_account.key();
    p.agent_authorization = ctx.accounts.agent_authorization.key();
    p.mint = ctx.accounts.mint.key();
    p.decimals = ctx.accounts.mint.decimals;
    p.max_per_tx = max_per_tx;
    p.daily_limit = daily_limit;
    p.approval_limit = approval_limit;
    p.window_start = 0;
    p.spent_in_window = 0;
    p.lifetime_spent = 0;
    p.tx_count = 0;
    p.reserved = [0; 32];

    emit!(PolicyConfigured {
        execution_account: p.execution_account,
        agent: ctx.accounts.agent_authorization.agent,
        mint: p.mint,
        max_per_tx,
        daily_limit,
        approval_limit,
    });
    Ok(())
}

#[derive(Accounts)]
pub struct UpdateSpendingLimit<'info> {
    pub owner: Signer<'info>,
    #[account(
        has_one = owner @ RelayError::NotOwner,
        seeds = [EXECUTION_ACCOUNT_SEED, execution_account.creator.as_ref(), &execution_account.account_id.to_le_bytes()],
        bump = execution_account.bump,
    )]
    pub execution_account: Account<'info, ExecutionAccount>,
    #[account(
        has_one = execution_account,
        seeds = [AGENT_SEED, execution_account.key().as_ref(), agent_authorization.agent.as_ref()],
        bump = agent_authorization.bump,
    )]
    pub agent_authorization: Account<'info, AgentAuthorization>,
    #[account(
        mut,
        has_one = execution_account,
        has_one = agent_authorization,
        seeds = [POLICY_SEED, agent_authorization.key().as_ref(), execution_policy.mint.as_ref()],
        bump = execution_policy.bump,
    )]
    pub execution_policy: Account<'info, ExecutionPolicy>,
}

/// Changes limits without resetting what has already been spent in the current window.
pub fn update_spending_limit(
    ctx: Context<UpdateSpendingLimit>,
    max_per_tx: u64,
    daily_limit: u64,
    approval_limit: u64,
) -> Result<()> {
    validate_limits(max_per_tx, daily_limit, approval_limit)?;
    let p = &mut ctx.accounts.execution_policy;
    p.max_per_tx = max_per_tx;
    p.daily_limit = daily_limit;
    p.approval_limit = approval_limit;
    emit!(PolicyConfigured {
        execution_account: p.execution_account,
        agent: ctx.accounts.agent_authorization.agent,
        mint: p.mint,
        max_per_tx,
        daily_limit,
        approval_limit,
    });
    Ok(())
}
