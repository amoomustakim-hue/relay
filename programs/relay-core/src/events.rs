use anchor_lang::prelude::*;

#[event]
pub struct ExecutionAccountCreated {
    pub execution_account: Pubkey,
    pub owner: Pubkey,
    pub account_id: u64,
    pub guardian: Option<Pubkey>,
}

#[event]
pub struct GuardianUpdated {
    pub execution_account: Pubkey,
    pub guardian: Option<Pubkey>,
}

#[event]
pub struct OwnershipTransferProposed {
    pub execution_account: Pubkey,
    pub owner: Pubkey,
    pub pending_owner: Pubkey,
}

#[event]
pub struct OwnershipTransferred {
    pub execution_account: Pubkey,
    pub previous_owner: Pubkey,
    pub new_owner: Pubkey,
}

#[event]
pub struct AccountStatusChanged {
    pub execution_account: Pubkey,
    pub suspended: bool,
    pub by: Pubkey,
}

#[event]
pub struct AssetRegistered {
    pub execution_account: Pubkey,
    pub mint: Pubkey,
    pub vault: Pubkey,
    pub token_account: Pubkey,
    pub decimals: u8,
}

#[event]
pub struct Deposited {
    pub execution_account: Pubkey,
    pub mint: Pubkey,
    pub depositor: Pubkey,
    pub amount: u64,
}

#[event]
pub struct Withdrawn {
    pub execution_account: Pubkey,
    pub mint: Pubkey,
    pub destination: Pubkey,
    pub amount: u64,
}

#[event]
pub struct AgentAuthorized {
    pub execution_account: Pubkey,
    pub agent: Pubkey,
    pub allowed_ops: u16,
    pub expires_at: Option<i64>,
}

#[event]
pub struct AgentUpdated {
    pub execution_account: Pubkey,
    pub agent: Pubkey,
    pub allowed_ops: u16,
    pub expires_at: Option<i64>,
}

#[event]
pub struct AgentRevocation {
    pub execution_account: Pubkey,
    pub agent: Pubkey,
    pub by: Pubkey,
}

#[event]
pub struct AllowlistChanged {
    pub execution_account: Pubkey,
    pub agent: Pubkey,
    /// 0 = recipient, 1 = program
    pub list: u8,
    pub address: Pubkey,
    pub added: bool,
}

#[event]
pub struct PolicyConfigured {
    pub execution_account: Pubkey,
    pub agent: Pubkey,
    pub mint: Pubkey,
    pub max_per_tx: u64,
    pub daily_limit: u64,
}

#[event]
pub struct TransferExecuted {
    pub execution_account: Pubkey,
    pub agent: Pubkey,
    pub nonce: u64,
    pub request_id: [u8; 16],
    pub mint: Pubkey,
    pub destination: Pubkey,
    pub recipient_owner: Pubkey,
    pub amount: u64,
    pub spent_in_window: u64,
    pub record: Pubkey,
}

#[event]
pub struct TransactionRecordClosed {
    pub execution_account: Pubkey,
    pub record: Pubkey,
}
