//! Execution Account lifecycle: creation, guardian, ownership rotation, suspension.

use anchor_lang::prelude::*;

use crate::{constants::*, errors::RelayError, events::*, state::*};

// ---------------------------------------------------------------- initialize

#[derive(Accounts)]
#[instruction(account_id: u64)]
pub struct InitializeExecutionAccount<'info> {
    #[account(mut)]
    pub creator: Signer<'info>,
    #[account(
        init,
        payer = creator,
        space = 8 + ExecutionAccount::INIT_SPACE,
        seeds = [EXECUTION_ACCOUNT_SEED, creator.key().as_ref(), &account_id.to_le_bytes()],
        bump,
    )]
    pub execution_account: Account<'info, ExecutionAccount>,
    pub system_program: Program<'info, System>,
}

pub fn initialize_execution_account(
    ctx: Context<InitializeExecutionAccount>,
    account_id: u64,
    guardian: Option<Pubkey>,
) -> Result<()> {
    let creator = ctx.accounts.creator.key();
    validate_guardian(guardian, &creator, &ctx.accounts.execution_account.key())?;
    let now = Clock::get()?.unix_timestamp;

    let ea = &mut ctx.accounts.execution_account;
    ea.version = ACCOUNT_VERSION;
    ea.bump = ctx.bumps.execution_account;
    ea.creator = creator;
    ea.account_id = account_id;
    ea.owner = creator;
    ea.pending_owner = None;
    ea.guardian = guardian;
    ea.status = AccountStatus::Active;
    ea.agent_count = 0;
    ea.created_at = now;
    ea.updated_at = now;
    ea.reserved = [0; 64];

    emit!(ExecutionAccountCreated {
        execution_account: ea.key(),
        owner: creator,
        account_id,
        guardian,
    });
    Ok(())
}

fn validate_guardian(guardian: Option<Pubkey>, owner: &Pubkey, ea: &Pubkey) -> Result<()> {
    if let Some(g) = guardian {
        require!(
            g != Pubkey::default() && g != *owner && g != *ea,
            RelayError::InvalidGuardian
        );
    }
    Ok(())
}

// ---------------------------------------------------------------- owner-only config

#[derive(Accounts)]
pub struct OwnerOnly<'info> {
    pub owner: Signer<'info>,
    #[account(
        mut,
        has_one = owner @ RelayError::NotOwner,
        seeds = [EXECUTION_ACCOUNT_SEED, execution_account.creator.as_ref(), &execution_account.account_id.to_le_bytes()],
        bump = execution_account.bump,
    )]
    pub execution_account: Account<'info, ExecutionAccount>,
}

pub fn update_execution_account(ctx: Context<OwnerOnly>, guardian: Option<Pubkey>) -> Result<()> {
    let ea_key = ctx.accounts.execution_account.key();
    let ea = &mut ctx.accounts.execution_account;
    validate_guardian(guardian, &ea.owner, &ea_key)?;
    ea.guardian = guardian;
    ea.updated_at = Clock::get()?.unix_timestamp;
    emit!(GuardianUpdated { execution_account: ea_key, guardian });
    Ok(())
}

pub fn propose_owner(ctx: Context<OwnerOnly>, new_owner: Pubkey) -> Result<()> {
    let ea_key = ctx.accounts.execution_account.key();
    let ea = &mut ctx.accounts.execution_account;
    require!(
        new_owner != Pubkey::default() && new_owner != ea.owner && new_owner != ea_key,
        RelayError::InvalidOwner
    );
    ea.pending_owner = Some(new_owner);
    ea.updated_at = Clock::get()?.unix_timestamp;
    emit!(OwnershipTransferProposed {
        execution_account: ea_key,
        owner: ea.owner,
        pending_owner: new_owner,
    });
    Ok(())
}

pub fn reactivate_execution_account(ctx: Context<OwnerOnly>) -> Result<()> {
    let ea_key = ctx.accounts.execution_account.key();
    let ea = &mut ctx.accounts.execution_account;
    require!(ea.status == AccountStatus::Suspended, RelayError::AccountAlreadyActive);
    ea.status = AccountStatus::Active;
    ea.updated_at = Clock::get()?.unix_timestamp;
    emit!(AccountStatusChanged {
        execution_account: ea_key,
        suspended: false,
        by: ctx.accounts.owner.key(),
    });
    Ok(())
}

// ---------------------------------------------------------------- accept ownership

#[derive(Accounts)]
pub struct AcceptOwner<'info> {
    pub new_owner: Signer<'info>,
    #[account(
        mut,
        constraint = execution_account.pending_owner == Some(new_owner.key()) @ RelayError::NotPendingOwner,
        seeds = [EXECUTION_ACCOUNT_SEED, execution_account.creator.as_ref(), &execution_account.account_id.to_le_bytes()],
        bump = execution_account.bump,
    )]
    pub execution_account: Account<'info, ExecutionAccount>,
}

pub fn accept_owner(ctx: Context<AcceptOwner>) -> Result<()> {
    let ea_key = ctx.accounts.execution_account.key();
    let ea = &mut ctx.accounts.execution_account;
    let previous_owner = ea.owner;
    ea.owner = ctx.accounts.new_owner.key();
    ea.pending_owner = None;
    // A guardian equal to the new owner would be meaningless; clear it.
    if ea.guardian == Some(ea.owner) {
        ea.guardian = None;
    }
    ea.updated_at = Clock::get()?.unix_timestamp;
    emit!(OwnershipTransferred {
        execution_account: ea_key,
        previous_owner,
        new_owner: ea.owner,
    });
    Ok(())
}

// ---------------------------------------------------------------- suspend (owner or guardian)

#[derive(Accounts)]
pub struct OwnerOrGuardian<'info> {
    pub authority: Signer<'info>,
    #[account(
        mut,
        constraint = execution_account.is_owner_or_guardian(&authority.key()) @ RelayError::NotOwnerOrGuardian,
        seeds = [EXECUTION_ACCOUNT_SEED, execution_account.creator.as_ref(), &execution_account.account_id.to_le_bytes()],
        bump = execution_account.bump,
    )]
    pub execution_account: Account<'info, ExecutionAccount>,
}

pub fn suspend_execution_account(ctx: Context<OwnerOrGuardian>) -> Result<()> {
    let ea_key = ctx.accounts.execution_account.key();
    let ea = &mut ctx.accounts.execution_account;
    require!(ea.status == AccountStatus::Active, RelayError::AccountSuspended);
    ea.status = AccountStatus::Suspended;
    ea.updated_at = Clock::get()?.unix_timestamp;
    emit!(AccountStatusChanged {
        execution_account: ea_key,
        suspended: true,
        by: ctx.accounts.authority.key(),
    });
    Ok(())
}
