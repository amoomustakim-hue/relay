//! On-chain account layouts. See `docs/architecture/ARCHITECTURE.md` §2.

use anchor_lang::prelude::*;

use crate::constants::{MAX_APPROVED_PROGRAMS, MAX_APPROVED_RECIPIENTS};

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug, InitSpace)]
pub enum AccountStatus {
    Active,
    Suspended,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug, InitSpace)]
pub enum AgentStatus {
    Active,
    /// Terminal in v1: a revoked agent key cannot be re-authorized on the same account.
    Revoked,
}

/// The root primitive. Its PDA is the SPL token authority for all of its vault token accounts.
///
/// Seeds: `["execution_account", creator, account_id.to_le_bytes()]`.
#[account]
#[derive(InitSpace, Debug)]
pub struct ExecutionAccount {
    pub version: u8,
    pub bump: u8,
    /// PDA seed. Immutable, so the address survives owner rotation.
    pub creator: Pubkey,
    /// PDA seed. Lets one creator hold many accounts.
    pub account_id: u64,
    /// Current ultimate authority.
    pub owner: Pubkey,
    pub pending_owner: Option<Pubkey>,
    /// Emergency key: may suspend the account and revoke agents. Nothing else.
    pub guardian: Option<Pubkey>,
    pub status: AccountStatus,
    pub agent_count: u16,
    pub created_at: i64,
    pub updated_at: i64,
    pub reserved: [u8; 64],
}

impl ExecutionAccount {
    pub fn is_owner_or_guardian(&self, key: &Pubkey) -> bool {
        *key == self.owner || self.guardian.as_ref() == Some(key)
    }
}

/// Registers a mint as supported for one Execution Account and keeps accounting.
/// Tokens live in the ATA of (ExecutionAccount PDA, mint). The token account's `amount`
/// is the authoritative balance; the counters here are an audit trail.
///
/// Seeds: `["vault", execution_account, mint]`.
#[account]
#[derive(InitSpace, Debug)]
pub struct VaultAccount {
    pub version: u8,
    pub bump: u8,
    pub execution_account: Pubkey,
    pub mint: Pubkey,
    pub token_account: Pubkey,
    pub decimals: u8,
    pub enabled: bool,
    pub total_deposited: u128,
    pub total_withdrawn: u128,
    pub total_executed: u128,
    /// Reserved for share-based accounting; always 0 in v1.
    pub total_shares: u128,
    /// Circuit breaker: max total spent by ALL agents per window in this mint.
    /// When an execution would exceed it, the account is suspended instead. `0` = disabled.
    pub breaker_limit: u64,
    pub breaker_window_start: i64,
    pub breaker_spent: u64,
    pub reserved: [u8; 32],
}

/// What one agent key may do on one Execution Account.
///
/// Seeds: `["agent", execution_account, agent]`.
#[account]
#[derive(InitSpace, Debug)]
pub struct AgentAuthorization {
    pub version: u8,
    pub bump: u8,
    pub execution_account: Pubkey,
    pub agent: Pubkey,
    pub label: [u8; 32],
    pub status: AgentStatus,
    /// Bitmask of `relay_policies::ops`.
    pub allowed_ops: u16,
    /// Programs this agent may cause RELAY to CPI into.
    #[max_len(MAX_APPROVED_PROGRAMS)]
    pub approved_programs: Vec<Pubkey>,
    /// Wallet owners whose token accounts may receive funds.
    #[max_len(MAX_APPROVED_RECIPIENTS)]
    pub approved_recipients: Vec<Pubkey>,
    pub expires_at: Option<i64>,
    /// Replay protection: every execution must carry exactly this value.
    pub next_nonce: u64,
    pub last_executed_at: i64,
    pub created_at: i64,
    pub reserved: [u8; 32],
}

/// Spending limits for one agent and one mint, in that mint's base units.
///
/// Seeds: `["policy", agent_authorization, mint]`.
#[account]
#[derive(InitSpace, Debug)]
pub struct ExecutionPolicy {
    pub version: u8,
    pub bump: u8,
    pub execution_account: Pubkey,
    pub agent_authorization: Pubkey,
    pub mint: Pubkey,
    pub decimals: u8,
    pub max_per_tx: u64,
    pub daily_limit: u64,
    /// Escalation: amounts up to this can be REQUESTED by the agent and executed only after
    /// owner approval. `0` = disabled; otherwise must be > `max_per_tx`.
    pub approval_limit: u64,
    pub window_start: i64,
    pub spent_in_window: u64,
    pub lifetime_spent: u128,
    pub tx_count: u64,
    pub reserved: [u8; 32],
}

/// One successful agent execution.
///
/// Seeds: `["record", agent_authorization, nonce.to_le_bytes()]`.
#[account]
#[derive(InitSpace, Debug)]
pub struct TransactionRecord {
    pub version: u8,
    pub bump: u8,
    pub execution_account: Pubkey,
    pub agent_authorization: Pubkey,
    pub agent: Pubkey,
    pub nonce: u64,
    /// Client idempotency key (e.g. a UUID), for off-chain correlation.
    pub request_id: [u8; 16],
    pub target_program: Pubkey,
    pub operation: u8,
    pub mint: Pubkey,
    pub destination: Pubkey,
    pub recipient_owner: Pubkey,
    pub amount: u64,
    pub slot: u64,
    pub timestamp: i64,
    pub rent_payer: Pubkey,
    /// `OUTCOME_*` constant: executed, blocked by circuit breaker, or approved by owner.
    pub outcome: u8,
    /// Human-readable reason supplied by the agent (UTF-8, zero-padded), e.g. "invoice #1042".
    pub purpose: [u8; 64],
    /// Optional hash committing to the agent's off-chain reasoning/prompt (all zeros = none).
    pub intent_hash: [u8; 32],
}

/// An agent's request to move more than it may move alone. Executes only on owner approval.
///
/// Seeds: `["request", agent_authorization, nonce.to_le_bytes()]`. Creating a request
/// consumes the agent's nonce, so requests and executions share one replay-protection sequence.
#[account]
#[derive(InitSpace, Debug)]
pub struct ExecutionRequest {
    pub version: u8,
    pub bump: u8,
    pub execution_account: Pubkey,
    pub agent_authorization: Pubkey,
    pub agent: Pubkey,
    pub nonce: u64,
    pub request_id: [u8; 16],
    pub mint: Pubkey,
    pub destination: Pubkey,
    pub recipient_owner: Pubkey,
    pub amount: u64,
    pub purpose: [u8; 64],
    pub intent_hash: [u8; 32],
    pub created_at: i64,
    pub expires_at: i64,
    pub rent_payer: Pubkey,
}
