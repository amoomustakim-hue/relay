//! Reclaiming rent from old transaction records.
//!
//! Closing a record does NOT reopen replay: replay protection is the agent's monotonic nonce.

use anchor_lang::prelude::*;

use crate::{constants::*, errors::RelayError, events::*, state::*};

#[derive(Accounts)]
pub struct CloseTransactionRecord<'info> {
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
        has_one = rent_payer,
        close = rent_payer,
        seeds = [RECORD_SEED, transaction_record.agent_authorization.as_ref(), &transaction_record.nonce.to_le_bytes()],
        bump = transaction_record.bump,
    )]
    pub transaction_record: Account<'info, TransactionRecord>,
    /// CHECK: must equal `transaction_record.rent_payer` (enforced by `has_one`); only receives lamports.
    #[account(mut)]
    pub rent_payer: UncheckedAccount<'info>,
}

pub fn close_transaction_record(ctx: Context<CloseTransactionRecord>) -> Result<()> {
    emit!(TransactionRecordClosed {
        execution_account: ctx.accounts.execution_account.key(),
        record: ctx.accounts.transaction_record.key(),
    });
    Ok(())
}
