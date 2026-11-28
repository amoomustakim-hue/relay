//! RELAY Vaults v1: register a mint, deposit, withdraw.
//!
//! Only classic SPL Token mints are accepted: `Account<Mint>` / `Account<TokenAccount>`
//! verify the account owner is the SPL Token program, so Token-2022 accounts are rejected.

use anchor_lang::prelude::*;
use anchor_spl::{
    associated_token::AssociatedToken,
    token::{self, Mint, Token, TokenAccount, TransferChecked},
};

use crate::{constants::*, errors::RelayError, events::*, state::*};

// ---------------------------------------------------------------- register_asset

#[derive(Accounts)]
pub struct RegisterAsset<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(
        has_one = owner @ RelayError::NotOwner,
        seeds = [EXECUTION_ACCOUNT_SEED, execution_account.creator.as_ref(), &execution_account.account_id.to_le_bytes()],
        bump = execution_account.bump,
    )]
    pub execution_account: Account<'info, ExecutionAccount>,
    pub mint: Account<'info, Mint>,
    #[account(
        init,
        payer = owner,
        space = 8 + VaultAccount::INIT_SPACE,
        seeds = [VAULT_SEED, execution_account.key().as_ref(), mint.key().as_ref()],
        bump,
    )]
    pub vault: Account<'info, VaultAccount>,
    /// The vault's ATA. `init_if_needed` is used ONLY here: anyone can create an ATA for any
    /// owner, so plain `init` would let a third party block registration. Anchor still
    /// verifies the mint, authority and token program of a pre-existing account.
    #[account(
        init_if_needed,
        payer = owner,
        associated_token::mint = mint,
        associated_token::authority = execution_account,
        associated_token::token_program = token_program,
    )]
    pub vault_token_account: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

pub fn register_asset(ctx: Context<RegisterAsset>) -> Result<()> {
    let vault_key = ctx.accounts.vault.key();
    let vault = &mut ctx.accounts.vault;
    vault.version = ACCOUNT_VERSION;
    vault.bump = ctx.bumps.vault;
    vault.execution_account = ctx.accounts.execution_account.key();
    vault.mint = ctx.accounts.mint.key();
    vault.token_account = ctx.accounts.vault_token_account.key();
    vault.decimals = ctx.accounts.mint.decimals;
    vault.enabled = true;
    vault.total_deposited = 0;
    vault.total_withdrawn = 0;
    vault.total_executed = 0;
    vault.total_shares = 0;
    vault.breaker_limit = 0;
    vault.breaker_window_start = 0;
    vault.breaker_spent = 0;
    vault.reserved = [0; 32];

    emit!(AssetRegistered {
        execution_account: vault.execution_account,
        mint: vault.mint,
        vault: vault_key,
        token_account: vault.token_account,
        decimals: vault.decimals,
    });
    Ok(())
}

// ---------------------------------------------------------------- deposit (anyone)

#[derive(Accounts)]
pub struct Deposit<'info> {
    pub depositor: Signer<'info>,
    #[account(
        seeds = [EXECUTION_ACCOUNT_SEED, execution_account.creator.as_ref(), &execution_account.account_id.to_le_bytes()],
        bump = execution_account.bump,
    )]
    pub execution_account: Account<'info, ExecutionAccount>,
    #[account(
        mut,
        has_one = execution_account,
        has_one = mint,
        seeds = [VAULT_SEED, execution_account.key().as_ref(), mint.key().as_ref()],
        bump = vault.bump,
    )]
    pub vault: Account<'info, VaultAccount>,
    pub mint: Account<'info, Mint>,
    #[account(mut, address = vault.token_account)]
    pub vault_token_account: Account<'info, TokenAccount>,
    #[account(mut, token::mint = mint, token::authority = depositor)]
    pub depositor_token_account: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

pub fn deposit(ctx: Context<Deposit>, amount: u64) -> Result<()> {
    require!(amount > 0, RelayError::ZeroAmount);
    require!(ctx.accounts.vault.enabled, RelayError::AssetDisabled);

    token::transfer_checked(
        CpiContext::new(
            Token::id(),
            TransferChecked {
                from: ctx.accounts.depositor_token_account.to_account_info(),
                mint: ctx.accounts.mint.to_account_info(),
                to: ctx.accounts.vault_token_account.to_account_info(),
                authority: ctx.accounts.depositor.to_account_info(),
            },
        ),
        amount,
        ctx.accounts.mint.decimals,
    )?;

    let vault = &mut ctx.accounts.vault;
    vault.total_deposited = vault
        .total_deposited
        .checked_add(amount as u128)
        .ok_or(RelayError::ArithmeticOverflow)?;

    emit!(Deposited {
        execution_account: vault.execution_account,
        mint: vault.mint,
        depositor: ctx.accounts.depositor.key(),
        amount,
    });
    Ok(())
}

// ---------------------------------------------------------------- withdraw (owner only)

#[derive(Accounts)]
pub struct Withdraw<'info> {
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
        has_one = mint,
        seeds = [VAULT_SEED, execution_account.key().as_ref(), mint.key().as_ref()],
        bump = vault.bump,
    )]
    pub vault: Account<'info, VaultAccount>,
    pub mint: Account<'info, Mint>,
    #[account(mut, address = vault.token_account)]
    pub vault_token_account: Account<'info, TokenAccount>,
    #[account(
        mut,
        token::mint = mint,
        constraint = destination.key() != vault_token_account.key() @ RelayError::InvalidDestination,
    )]
    pub destination: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

/// Owner withdrawal. Deliberately allowed while the account is Suspended:
/// suspension freezes agents, never the owner's exit.
pub fn withdraw(ctx: Context<Withdraw>, amount: u64) -> Result<()> {
    require!(amount > 0, RelayError::ZeroAmount);
    require!(
        ctx.accounts.vault_token_account.amount >= amount,
        RelayError::InsufficientVaultBalance
    );

    let ea = &ctx.accounts.execution_account;
    let id = ea.account_id.to_le_bytes();
    let bump = [ea.bump];
    let seeds: &[&[u8]] = &[EXECUTION_ACCOUNT_SEED, ea.creator.as_ref(), &id, &bump];

    token::transfer_checked(
        CpiContext::new_with_signer(
            Token::id(),
            TransferChecked {
                from: ctx.accounts.vault_token_account.to_account_info(),
                mint: ctx.accounts.mint.to_account_info(),
                to: ctx.accounts.destination.to_account_info(),
                authority: ctx.accounts.execution_account.to_account_info(),
            },
            &[seeds],
        ),
        amount,
        ctx.accounts.mint.decimals,
    )?;

    let vault = &mut ctx.accounts.vault;
    vault.total_withdrawn = vault
        .total_withdrawn
        .checked_add(amount as u128)
        .ok_or(RelayError::ArithmeticOverflow)?;

    emit!(Withdrawn {
        execution_account: vault.execution_account,
        mint: vault.mint,
        destination: ctx.accounts.destination.key(),
        amount,
    });
    Ok(())
}

// ---------------------------------------------------------------- circuit breaker (owner only)

#[derive(Accounts)]
pub struct ConfigureCircuitBreaker<'info> {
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
        seeds = [VAULT_SEED, execution_account.key().as_ref(), vault.mint.as_ref()],
        bump = vault.bump,
    )]
    pub vault: Account<'info, VaultAccount>,
}

/// Sets the account-wide limit on autonomous agent spending in this mint per 24h window
/// (`0` disables it) and resets the breaker's window. After a trip, the owner reviews,
/// calls this to reset, then `reactivate_execution_account`.
pub fn configure_circuit_breaker(ctx: Context<ConfigureCircuitBreaker>, limit: u64) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let vault = &mut ctx.accounts.vault;
    vault.breaker_limit = limit;
    vault.breaker_window_start = now;
    vault.breaker_spent = 0;
    emit!(CircuitBreakerConfigured {
        execution_account: vault.execution_account,
        mint: vault.mint,
        limit,
    });
    Ok(())
}
