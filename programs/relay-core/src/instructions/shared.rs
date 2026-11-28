//! Checks and helpers shared by every agent-initiated path (direct execution and escalation).

use anchor_lang::prelude::*;
use anchor_spl::token::{self, Token, TransferChecked};
use relay_policies::{is_expired, ops};

use crate::{constants::*, errors::RelayError, state::*};

/// Inputs to [`check_agent`]. Keys are passed explicitly so the same checks serve every
/// instruction regardless of how its accounts are declared.
pub struct AgentRequest<'a> {
    pub execution_account: &'a ExecutionAccount,
    pub auth: &'a AgentAuthorization,
    pub policy: &'a ExecutionPolicy,
    pub vault: &'a VaultAccount,
    pub mint_decimals: u8,
    pub vault_token_account: Pubkey,
    pub destination: Pubkey,
    pub recipient_owner: Pubkey,
    pub token_program: Pubkey,
    pub nonce: u64,
    pub now: i64,
}

/// Account/agent status, operation, target program, nonce, asset and destination checks.
/// Spending limits are NOT checked here; each path applies its own amount rules.
pub fn check_agent(r: &AgentRequest) -> Result<()> {
    require!(r.execution_account.status == AccountStatus::Active, RelayError::AccountSuspended);
    require!(r.auth.status == AgentStatus::Active, RelayError::AgentRevoked);
    require!(!is_expired(r.auth.expires_at, r.now), RelayError::AgentExpired);
    require!(ops::has(r.auth.allowed_ops, ops::TRANSFER), RelayError::OperationNotPermitted);
    require!(r.auth.approved_programs.contains(&r.token_program), RelayError::ProgramNotApproved);
    require!(r.nonce == r.auth.next_nonce, RelayError::InvalidNonce);
    require!(r.vault.enabled, RelayError::AssetDisabled);
    require!(
        r.mint_decimals == r.policy.decimals && r.mint_decimals == r.vault.decimals,
        RelayError::DecimalsMismatch
    );
    require!(r.destination != r.vault_token_account, RelayError::InvalidDestination);
    require!(
        r.auth.approved_recipients.contains(&r.recipient_owner),
        RelayError::RecipientNotApproved
    );
    Ok(())
}

/// Every agent action must say why it is happening.
pub fn require_purpose(purpose: &[u8; PURPOSE_LEN]) -> Result<()> {
    require!(purpose.iter().any(|b| *b != 0), RelayError::MissingPurpose);
    Ok(())
}

/// Move tokens out of the vault, signed by the Execution Account PDA.
pub fn transfer_from_vault<'info>(
    execution_account: &Account<'info, ExecutionAccount>,
    from: AccountInfo<'info>,
    mint: AccountInfo<'info>,
    to: AccountInfo<'info>,
    amount: u64,
    decimals: u8,
) -> Result<()> {
    let id = execution_account.account_id.to_le_bytes();
    let bump = [execution_account.bump];
    let seeds: &[&[u8]] = &[EXECUTION_ACCOUNT_SEED, execution_account.creator.as_ref(), &id, &bump];
    token::transfer_checked(
        CpiContext::new_with_signer(
            Token::id(),
            TransferChecked { from, mint, to, authority: execution_account.to_account_info() },
            &[seeds],
        ),
        amount,
        decimals,
    )
}
