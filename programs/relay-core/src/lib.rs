//! # RELAY Core
//!
//! Programmable Execution Accounts for autonomous applications on Solana.
//!
//! An owner deposits SPL tokens into an Execution Account and authorizes agent keys with
//! narrow, on-chain-enforced permissions: allowed operations, approved target programs,
//! approved recipients, per-transaction and daily limits, expiry, and replay protection.
//! The owner (or an optional guardian) can revoke agents or suspend the account at any time.
//!
//! Architecture: `docs/architecture/ARCHITECTURE.md`. Not audited.

use anchor_lang::prelude::*;

pub mod constants;
pub mod errors;
pub mod events;
pub mod instructions;
pub mod state;

pub use instructions::*;

declare_id!("9yhzRYBeUKddHtsPbuCcSB9p76Syiz4H743t81Pw9215");

#[program]
pub mod relay_core {
    use super::*;

    // ----- Execution Account (owner) -----

    pub fn initialize_execution_account(
        ctx: Context<InitializeExecutionAccount>,
        account_id: u64,
        guardian: Option<Pubkey>,
    ) -> Result<()> {
        instructions::account::initialize_execution_account(ctx, account_id, guardian)
    }

    pub fn update_execution_account(ctx: Context<OwnerOnly>, guardian: Option<Pubkey>) -> Result<()> {
        instructions::account::update_execution_account(ctx, guardian)
    }

    pub fn propose_owner(ctx: Context<OwnerOnly>, new_owner: Pubkey) -> Result<()> {
        instructions::account::propose_owner(ctx, new_owner)
    }

    pub fn accept_owner(ctx: Context<AcceptOwner>) -> Result<()> {
        instructions::account::accept_owner(ctx)
    }

    pub fn suspend_execution_account(ctx: Context<OwnerOrGuardian>) -> Result<()> {
        instructions::account::suspend_execution_account(ctx)
    }

    pub fn reactivate_execution_account(ctx: Context<OwnerOnly>) -> Result<()> {
        instructions::account::reactivate_execution_account(ctx)
    }

    // ----- Vaults -----

    pub fn register_asset(ctx: Context<RegisterAsset>) -> Result<()> {
        instructions::assets::register_asset(ctx)
    }

    pub fn deposit(ctx: Context<Deposit>, amount: u64) -> Result<()> {
        instructions::assets::deposit(ctx, amount)
    }

    pub fn withdraw(ctx: Context<Withdraw>, amount: u64) -> Result<()> {
        instructions::assets::withdraw(ctx, amount)
    }

    // ----- Agents -----

    pub fn authorize_agent(
        ctx: Context<AuthorizeAgent>,
        agent: Pubkey,
        label: [u8; 32],
        allowed_ops: u16,
        expires_at: Option<i64>,
    ) -> Result<()> {
        instructions::agents::authorize_agent(ctx, agent, label, allowed_ops, expires_at)
    }

    pub fn update_agent(ctx: Context<ConfigureAgent>, allowed_ops: u16, expires_at: Option<i64>) -> Result<()> {
        instructions::agents::update_agent(ctx, allowed_ops, expires_at)
    }

    pub fn revoke_agent(ctx: Context<RevokeAgent>) -> Result<()> {
        instructions::agents::revoke_agent(ctx)
    }

    pub fn renounce_agent(ctx: Context<RenounceAgent>) -> Result<()> {
        instructions::agents::renounce_agent(ctx)
    }

    pub fn add_approved_recipient(ctx: Context<ConfigureAgent>, recipient: Pubkey) -> Result<()> {
        instructions::agents::add_approved_recipient(ctx, recipient)
    }

    pub fn remove_approved_recipient(ctx: Context<ConfigureAgent>, recipient: Pubkey) -> Result<()> {
        instructions::agents::remove_approved_recipient(ctx, recipient)
    }

    pub fn add_approved_program(ctx: Context<ConfigureAgent>, program: Pubkey) -> Result<()> {
        instructions::agents::add_approved_program(ctx, program)
    }

    pub fn remove_approved_program(ctx: Context<ConfigureAgent>, program: Pubkey) -> Result<()> {
        instructions::agents::remove_approved_program(ctx, program)
    }

    // ----- Policies -----

    pub fn configure_policy(
        ctx: Context<ConfigurePolicy>,
        max_per_tx: u64,
        daily_limit: u64,
        approval_limit: u64,
    ) -> Result<()> {
        instructions::policy::configure_policy(ctx, max_per_tx, daily_limit, approval_limit)
    }

    pub fn update_spending_limit(
        ctx: Context<UpdateSpendingLimit>,
        max_per_tx: u64,
        daily_limit: u64,
        approval_limit: u64,
    ) -> Result<()> {
        instructions::policy::update_spending_limit(ctx, max_per_tx, daily_limit, approval_limit)
    }

    // ----- Agent execution (built-in SPL Token Transfer adapter) -----

    pub fn execute_transfer(
        ctx: Context<ExecuteTransfer>,
        amount: u64,
        nonce: u64,
        request_id: [u8; 16],
        purpose: [u8; 64],
        intent_hash: [u8; 32],
    ) -> Result<()> {
        instructions::execute::execute_transfer(ctx, amount, nonce, request_id, purpose, intent_hash)
    }

    // ----- Approval escalation -----

    #[allow(clippy::too_many_arguments)]
    pub fn request_transfer(
        ctx: Context<RequestTransfer>,
        amount: u64,
        nonce: u64,
        request_id: [u8; 16],
        purpose: [u8; 64],
        intent_hash: [u8; 32],
        ttl_seconds: u32,
    ) -> Result<()> {
        instructions::requests::request_transfer(ctx, amount, nonce, request_id, purpose, intent_hash, ttl_seconds)
    }

    pub fn approve_request(ctx: Context<ApproveRequest>) -> Result<()> {
        instructions::requests::approve_request(ctx)
    }

    pub fn deny_request(ctx: Context<DenyRequest>) -> Result<()> {
        instructions::requests::deny_request(ctx)
    }

    // ----- Circuit breaker -----

    pub fn configure_circuit_breaker(ctx: Context<ConfigureCircuitBreaker>, limit: u64) -> Result<()> {
        instructions::assets::configure_circuit_breaker(ctx, limit)
    }

    // ----- Records -----

    pub fn close_transaction_record(ctx: Context<CloseTransactionRecord>) -> Result<()> {
        instructions::records::close_transaction_record(ctx)
    }
}
