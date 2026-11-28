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
