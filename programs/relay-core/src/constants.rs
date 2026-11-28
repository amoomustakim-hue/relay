//! PDA seeds and protocol limits. See `docs/architecture/ARCHITECTURE.md` §3.

pub const EXECUTION_ACCOUNT_SEED: &[u8] = b"execution_account";
pub const VAULT_SEED: &[u8] = b"vault";
pub const AGENT_SEED: &[u8] = b"agent";
pub const POLICY_SEED: &[u8] = b"policy";
pub const RECORD_SEED: &[u8] = b"record";

/// Current layout version written into every account.
pub const ACCOUNT_VERSION: u8 = 1;

/// Maximum entries in `AgentAuthorization::approved_programs`.
pub const MAX_APPROVED_PROGRAMS: usize = 8;
/// Maximum entries in `AgentAuthorization::approved_recipients`.
pub const MAX_APPROVED_RECIPIENTS: usize = 16;

/// Operation codes stored in `TransactionRecord::operation`.
pub const OPERATION_TRANSFER: u8 = 1;
pub const REQUEST_SEED: &[u8] = b"request";

/// `TransactionRecord::outcome` values.
pub const OUTCOME_EXECUTED: u8 = 0;
/// The circuit breaker tripped: no tokens moved and the account was suspended.
pub const OUTCOME_BLOCKED_BY_BREAKER: u8 = 1;
/// An escalated request was approved by the owner and executed.
pub const OUTCOME_APPROVED_BY_OWNER: u8 = 2;

/// Bytes available for a human-readable payment purpose (UTF-8, zero-padded).
pub const PURPOSE_LEN: usize = 64;

/// Escalated requests must expire between 1 minute and 7 days after creation.
pub const MIN_REQUEST_TTL: u32 = 60;
pub const MAX_REQUEST_TTL: u32 = 7 * 86_400;
