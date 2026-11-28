//! Agent authorization, allowlists and revocation.

use anchor_lang::prelude::*;
use anchor_spl::token::Token;
use relay_policies::ops;

use crate::{constants::*, errors::RelayError, events::*, state::*};

/// Programs an agent may be approved to target in this protocol version.
/// v1: only the SPL Token program (built-in `spl-token-transfer` adapter).
pub fn is_supported_target_program(program: &Pubkey) -> bool {
    *program == Token::id()
}

fn validate_agent_params(allowed_ops: u16, expires_at: Option<i64>, now: i64) -> Result<()> {
    require!(ops::is_valid_mask(allowed_ops), RelayError::InvalidOperations);
    if let Some(t) = expires_at {
        require!(t > now, RelayError::InvalidExpiration);
    }
    Ok(())
}

// ---------------------------------------------------------------- authorize_agent

#[derive(Accounts)]
#[instruction(agent: Pubkey)]
pub struct AuthorizeAgent<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(
        mut,
        has_one = owner @ RelayError::NotOwner,
        seeds = [EXECUTION_ACCOUNT_SEED, execution_account.creator.as_ref(), &execution_account.account_id.to_le_bytes()],
        bump = execution_account.bump,
    )]
    pub execution_account: Account<'info, ExecutionAccount>,
    #[account(
        init,
        payer = owner,
        space = 8 + AgentAuthorization::INIT_SPACE,
        seeds = [AGENT_SEED, execution_account.key().as_ref(), agent.as_ref()],
        bump,
    )]
    pub agent_authorization: Account<'info, AgentAuthorization>,
    pub system_program: Program<'info, System>,
}

pub fn authorize_agent(
    ctx: Context<AuthorizeAgent>,
    agent: Pubkey,
    label: [u8; 32],
    allowed_ops: u16,
    expires_at: Option<i64>,
) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let ea_key = ctx.accounts.execution_account.key();
    let ea = &mut ctx.accounts.execution_account;
    require!(
        agent != Pubkey::default() && agent != ea.owner && agent != ea_key,
        RelayError::InvalidAgent
    );
    validate_agent_params(allowed_ops, expires_at, now)?;
    ea.agent_count = ea.agent_count.checked_add(1).ok_or(RelayError::ArithmeticOverflow)?;
    ea.updated_at = now;

    let auth = &mut ctx.accounts.agent_authorization;
    auth.version = ACCOUNT_VERSION;
    auth.bump = ctx.bumps.agent_authorization;
    auth.execution_account = ea_key;
    auth.agent = agent;
    auth.label = label;
    auth.status = AgentStatus::Active;
    auth.allowed_ops = allowed_ops;
    auth.approved_programs = Vec::new();
    auth.approved_recipients = Vec::new();
    auth.expires_at = expires_at;
    auth.next_nonce = 0;
    auth.last_executed_at = 0;
    auth.created_at = now;
    auth.reserved = [0; 32];

    emit!(AgentAuthorized { execution_account: ea_key, agent, allowed_ops, expires_at });
    Ok(())
}

// ---------------------------------------------------------------- owner config of an agent

#[derive(Accounts)]
pub struct ConfigureAgent<'info> {
    pub owner: Signer<'info>,
    #[account(
        has_one = owner @ RelayError::NotOwner,
        seeds = [EXECUTION_ACCOUNT_SEED, execution_account.creator.as_ref(), &execution_account.account_id.to_le_bytes()],
        bump = execution_account.bump,
    )]
    pub execution_account: Account<'info, ExecutionAccount>,
    #[account(
        mut,
        has_one = execution_account,
        constraint = agent_authorization.status == AgentStatus::Active @ RelayError::AgentRevoked,
        seeds = [AGENT_SEED, execution_account.key().as_ref(), agent_authorization.agent.as_ref()],
        bump = agent_authorization.bump,
    )]
    pub agent_authorization: Account<'info, AgentAuthorization>,
}

pub fn update_agent(ctx: Context<ConfigureAgent>, allowed_ops: u16, expires_at: Option<i64>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    validate_agent_params(allowed_ops, expires_at, now)?;
    let auth = &mut ctx.accounts.agent_authorization;
    auth.allowed_ops = allowed_ops;
    auth.expires_at = expires_at;
    emit!(AgentUpdated {
        execution_account: auth.execution_account,
        agent: auth.agent,
        allowed_ops,
        expires_at,
    });
    Ok(())
}

const LIST_RECIPIENT: u8 = 0;
const LIST_PROGRAM: u8 = 1;

fn add_to(list: &mut Vec<Pubkey>, max: usize, address: Pubkey) -> Result<()> {
    require!(!list.contains(&address), RelayError::AlreadyApproved);
    require!(list.len() < max, RelayError::AllowlistFull);
    list.push(address);
    Ok(())
}

fn remove_from(list: &mut Vec<Pubkey>, address: &Pubkey) -> Result<()> {
    let idx = list
        .iter()
        .position(|k| k == address)
        .ok_or(RelayError::NotInAllowlist)?;
    list.swap_remove(idx);
    Ok(())
}

pub fn add_approved_recipient(ctx: Context<ConfigureAgent>, recipient: Pubkey) -> Result<()> {
    require!(
        recipient != Pubkey::default() && recipient != ctx.accounts.execution_account.key(),
        RelayError::InvalidDestination
    );
    let auth = &mut ctx.accounts.agent_authorization;
    add_to(&mut auth.approved_recipients, MAX_APPROVED_RECIPIENTS, recipient)?;
    emit_list_change(auth, LIST_RECIPIENT, recipient, true);
    Ok(())
}

pub fn remove_approved_recipient(ctx: Context<ConfigureAgent>, recipient: Pubkey) -> Result<()> {
    let auth = &mut ctx.accounts.agent_authorization;
    remove_from(&mut auth.approved_recipients, &recipient)?;
    emit_list_change(auth, LIST_RECIPIENT, recipient, false);
    Ok(())
}

pub fn add_approved_program(ctx: Context<ConfigureAgent>, program: Pubkey) -> Result<()> {
    require!(is_supported_target_program(&program), RelayError::UnsupportedProgram);
    let auth = &mut ctx.accounts.agent_authorization;
    add_to(&mut auth.approved_programs, MAX_APPROVED_PROGRAMS, program)?;
    emit_list_change(auth, LIST_PROGRAM, program, true);
    Ok(())
}

pub fn remove_approved_program(ctx: Context<ConfigureAgent>, program: Pubkey) -> Result<()> {
    let auth = &mut ctx.accounts.agent_authorization;
    remove_from(&mut auth.approved_programs, &program)?;
    emit_list_change(auth, LIST_PROGRAM, program, false);
    Ok(())
}

fn emit_list_change(auth: &AgentAuthorization, list: u8, address: Pubkey, added: bool) {
    emit!(AllowlistChanged {
        execution_account: auth.execution_account,
        agent: auth.agent,
        list,
        address,
        added,
    });
}

// ---------------------------------------------------------------- revoke (owner or guardian)

#[derive(Accounts)]
pub struct RevokeAgent<'info> {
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
        seeds = [AGENT_SEED, execution_account.key().as_ref(), agent_authorization.agent.as_ref()],
        bump = agent_authorization.bump,
    )]
    pub agent_authorization: Account<'info, AgentAuthorization>,
}

/// Works even while the account is suspended.
pub fn revoke_agent(ctx: Context<RevokeAgent>) -> Result<()> {
    let auth = &mut ctx.accounts.agent_authorization;
    require!(auth.status == AgentStatus::Active, RelayError::AgentRevoked);
    auth.status = AgentStatus::Revoked;
    emit!(AgentRevocation {
        execution_account: auth.execution_account,
        agent: auth.agent,
        by: ctx.accounts.authority.key(),
    });
    Ok(())
}

// ---------------------------------------------------------------- renounce (agent revokes itself)

#[derive(Accounts)]
pub struct RenounceAgent<'info> {
    pub agent: Signer<'info>,
    #[account(
        mut,
        has_one = agent,
        seeds = [AGENT_SEED, agent_authorization.execution_account.as_ref(), agent.key().as_ref()],
        bump = agent_authorization.bump,
    )]
    pub agent_authorization: Account<'info, AgentAuthorization>,
}

pub fn renounce_agent(ctx: Context<RenounceAgent>) -> Result<()> {
    let auth = &mut ctx.accounts.agent_authorization;
    require!(auth.status == AgentStatus::Active, RelayError::AgentRevoked);
    auth.status = AgentStatus::Revoked;
    emit!(AgentRevocation {
        execution_account: auth.execution_account,
        agent: auth.agent,
        by: ctx.accounts.agent.key(),
    });
    Ok(())
}
