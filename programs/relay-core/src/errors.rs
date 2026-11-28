use anchor_lang::prelude::*;
use relay_policies::PolicyError;

/// Every RELAY rejection has its own code (6000 + index). Do not reorder: codes are part of the
/// public interface used by the SDKs, the runtime indexer and the tests.
#[error_code]
pub enum RelayError {
    #[msg("Execution Account is suspended")]
    AccountSuspended, // 6000
    #[msg("Execution Account is already active")]
    AccountAlreadyActive,
    #[msg("Signer is not the Execution Account owner")]
    NotOwner,
    #[msg("Signer is not the owner or guardian")]
    NotOwnerOrGuardian,
    #[msg("Signer is not the pending owner")]
    NotPendingOwner,
    #[msg("Agent authorization has been revoked")]
    AgentRevoked, // 6005
    #[msg("Agent authorization has expired")]
    AgentExpired,
    #[msg("Operation is not permitted for this agent")]
    OperationNotPermitted,
    #[msg("Target program is not approved for this agent")]
    ProgramNotApproved,
    #[msg("Recipient is not approved for this agent")]
    RecipientNotApproved,
    #[msg("Nonce does not match the agent's next nonce")]
    InvalidNonce, // 6010
    #[msg("Amount must be greater than zero")]
    ZeroAmount,
    #[msg("Amount exceeds the per-transaction limit")]
    ExceedsPerTransactionLimit,
    #[msg("Amount exceeds the remaining daily limit")]
    ExceedsDailyLimit,
    #[msg("Spending limits are invalid (zero, or max_per_tx > daily_limit)")]
    InvalidLimits,
    #[msg("Vault balance is insufficient")]
    InsufficientVaultBalance, // 6015
    #[msg("Asset is not enabled for this Execution Account")]
    AssetDisabled,
    #[msg("Mint decimals do not match the policy")]
    DecimalsMismatch,
    #[msg("Destination token account is not allowed")]
    InvalidDestination,
    #[msg("Invalid agent key")]
    InvalidAgent,
    #[msg("Invalid operations mask")]
    InvalidOperations, // 6020
    #[msg("Expiration must be in the future")]
    InvalidExpiration,
    #[msg("Address is already in the allowlist")]
    AlreadyApproved,
    #[msg("Allowlist is full")]
    AllowlistFull,
    #[msg("Address is not in the allowlist")]
    NotInAllowlist,
    #[msg("Program is not a supported adapter target")]
    UnsupportedProgram, // 6025
    #[msg("Invalid guardian key")]
    InvalidGuardian,
    #[msg("Invalid owner key")]
    InvalidOwner,
    #[msg("Arithmetic overflow")]
    ArithmeticOverflow,
    #[msg("Approval escalation is not enabled for this policy")]
    EscalationDisabled, // 6029
    #[msg("Amount exceeds the approval limit")]
    ExceedsApprovalLimit,
    #[msg("Execution request has expired")]
    RequestExpired,
    #[msg("Request TTL must be between 60 seconds and 7 days")]
    InvalidRequestTtl,
    #[msg("A payment purpose is required")]
    MissingPurpose,
    #[msg("Accounts do not match the execution request")]
    RequestMismatch,
}

impl From<PolicyError> for RelayError {
    fn from(e: PolicyError) -> Self {
        match e {
            PolicyError::ZeroAmount => RelayError::ZeroAmount,
            PolicyError::ExceedsPerTransactionLimit => RelayError::ExceedsPerTransactionLimit,
            PolicyError::ExceedsDailyLimit => RelayError::ExceedsDailyLimit,
            PolicyError::InvalidLimits => RelayError::InvalidLimits,
            PolicyError::ArithmeticOverflow => RelayError::ArithmeticOverflow,
        }
    }
}
