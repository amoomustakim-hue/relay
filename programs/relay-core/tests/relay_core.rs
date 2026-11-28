//! RELAY Core integration tests (LiteSVM, real compiled program).
//!
//! Positive paths first, then the negative-authorization matrix: every rejection asserts the
//! exact on-chain error code, so a test can't pass for the wrong reason.

mod common;

use anchor_lang::error::ErrorCode as AnchorError;
use anchor_lang::prelude::Pubkey;
use common::*;
use relay_core::{errors::RelayError, state::*};
use relay_policies::{ops, WINDOW_SECONDS};
use solana_keypair::Keypair;
use solana_signer::Signer;

// =========================================================== positive paths

#[test]
fn setup_creates_expected_state() {
    let f = Fixture::ready();
    let ea = f.execution_account();
    assert_eq!(ea.owner, f.owner.pubkey());
    assert_eq!(ea.creator, f.owner.pubkey());
    assert_eq!(ea.guardian, Some(f.guardian.pubkey()));
    assert_eq!(ea.status, AccountStatus::Active);
    assert_eq!(ea.agent_count, 1);

    let vault: VaultAccount = f.fetch(&f.vault);
    assert_eq!(vault.token_account, f.vault_ta);
    assert_eq!(vault.decimals, DECIMALS);
    assert_eq!(vault.total_deposited, (1_000 * UNIT) as u128);
    assert_eq!(f.token_balance(&f.vault_ta), 1_000 * UNIT);
    assert_eq!(f.token_balance(&f.owner_ta), 0);

    let auth = f.agent_auth();
    assert_eq!(auth.status, AgentStatus::Active);
    assert_eq!(auth.approved_recipients, vec![f.recipient.pubkey()]);
    assert_eq!(auth.approved_programs, vec![token_program()]);
    assert_eq!(auth.next_nonce, 0);

    let p = f.policy_state();
    assert_eq!((p.max_per_tx, p.daily_limit, p.decimals), (50 * UNIT, 100 * UNIT, DECIMALS));
}

#[test]
fn agent_executes_permitted_transfer() {
    let mut f = Fixture::ready();
    f.execute(20 * UNIT).unwrap();

    assert_eq!(f.token_balance(&f.recipient_ta), 20 * UNIT);
    assert_eq!(f.token_balance(&f.vault_ta), 980 * UNIT);

    let p = f.policy_state();
    assert_eq!(p.spent_in_window, 20 * UNIT);
    assert_eq!(p.window_start, T0);
    assert_eq!(p.tx_count, 1);
    assert_eq!(f.agent_auth().next_nonce, 1);

    let record: TransactionRecord = f.fetch(&pda_record(&f.auth, 0));
    assert_eq!(record.agent, f.agent.pubkey());
    assert_eq!(record.amount, 20 * UNIT);
    assert_eq!(record.destination, f.recipient_ta);
    assert_eq!(record.recipient_owner, f.recipient.pubkey());
    assert_eq!(record.target_program, token_program());
    assert_eq!(record.nonce, 0);
    assert_eq!(record.rent_payer, f.agent.pubkey());

    let vault: VaultAccount = f.fetch(&f.vault);
    assert_eq!(vault.total_executed, (20 * UNIT) as u128);
}

#[test]
fn daily_window_rolls_over_after_24h() {
    let mut f = Fixture::ready();
    f.execute(50 * UNIT).unwrap();
    f.execute(50 * UNIT).unwrap();
    assert_code(f.execute(UNIT), relay_err(RelayError::ExceedsDailyLimit));

    f.warp(WINDOW_SECONDS - 1);
    assert_code(f.execute(UNIT), relay_err(RelayError::ExceedsDailyLimit));

    f.warp(1);
    f.execute(UNIT).unwrap();
    let p = f.policy_state();
    assert_eq!(p.spent_in_window, UNIT);
    assert_eq!(p.window_start, T0 + WINDOW_SECONDS);
    assert_eq!(p.lifetime_spent, (101 * UNIT) as u128);
}

#[test]
fn owner_can_withdraw_even_while_suspended() {
    let mut f = Fixture::ready();
    let owner = f.owner.insecure_clone();
    let dest = f.owner_ta;
    f.withdraw_as(&owner, 100 * UNIT, &dest).unwrap();
    assert_eq!(f.token_balance(&f.owner_ta), 100 * UNIT);

    f.suspend_as(&owner).unwrap();
    f.withdraw_as(&owner, 900 * UNIT, &dest).unwrap();
    assert_eq!(f.token_balance(&f.vault_ta), 0);
    let vault: VaultAccount = f.fetch(&f.vault);
    assert_eq!(vault.total_withdrawn, (1_000 * UNIT) as u128);
}

#[test]
fn suspend_and_reactivate() {
    let mut f = Fixture::ready();
    let owner = f.owner.insecure_clone();
    f.suspend_as(&owner).unwrap();
    assert_code(f.execute(UNIT), relay_err(RelayError::AccountSuspended));
    f.reactivate_as(&owner).unwrap();
    f.execute(UNIT).unwrap();
}

#[test]
fn spending_limit_update_keeps_spent_amount() {
    let mut f = Fixture::ready();
    f.execute(40 * UNIT).unwrap();
    f.update_spending_limit(10 * UNIT, 45 * UNIT, 0).unwrap();
    assert_code(f.execute(11 * UNIT), relay_err(RelayError::ExceedsPerTransactionLimit));
    assert_code(f.execute(6 * UNIT), relay_err(RelayError::ExceedsDailyLimit));
    f.execute(5 * UNIT).unwrap();
    assert_eq!(f.policy_state().spent_in_window, 45 * UNIT);
}

#[test]
fn ownership_rotation_is_two_step() {
    let mut f = Fixture::ready();
    let new_owner = Keypair::new();
    f.svm.airdrop(&new_owner.pubkey(), 1_000_000_000).unwrap();
    let stranger = Keypair::new();
    f.svm.airdrop(&stranger.pubkey(), 1_000_000_000).unwrap();

    f.propose_owner(&new_owner.pubkey()).unwrap();
    assert_code(f.accept_owner_as(&stranger), relay_err(RelayError::NotPendingOwner));
    f.accept_owner_as(&new_owner).unwrap();

    let ea = f.execution_account();
    assert_eq!(ea.owner, new_owner.pubkey());
    assert_eq!(ea.pending_owner, None);

    // Old owner lost authority; new owner has it.
    let old = f.owner.insecure_clone();
    let dest = f.owner_ta;
    assert_code(f.withdraw_as(&old, UNIT, &dest), relay_err(RelayError::NotOwner));
    f.withdraw_as(&new_owner, UNIT, &dest).unwrap();
}

#[test]
fn closing_a_record_refunds_payer_and_does_not_reopen_replay() {
    let mut f = Fixture::ready();
    f.execute(10 * UNIT).unwrap();
    let record = pda_record(&f.auth, 0);
    let rent = f.lamports(&record);
    assert!(rent > 0);

    let before = f.lamports(&f.agent.pubkey());
    let ix = f.ix(
        relay_core::instruction::CloseTransactionRecord {},
        relay_core::accounts::CloseTransactionRecord {
            owner: f.owner.pubkey(),
            execution_account: f.ea,
            transaction_record: record,
            rent_payer: f.agent.pubkey(),
        },
    );
    let owner = f.owner.insecure_clone();
    f.send(&[ix], &[&owner]).unwrap();
    assert!(!f.exists(&record));
    assert_eq!(f.lamports(&f.agent.pubkey()), before + rent);

    // Replaying nonce 0 is still rejected.
    let agent = f.agent.insecure_clone();
    let mut p = ExecParams::new(&agent.pubkey(), UNIT);
    p.nonce = Some(0);
    assert_code(f.execute_with(&agent, p), relay_err(RelayError::InvalidNonce));
}

#[test]
fn non_owner_cannot_close_record() {
    let mut f = Fixture::ready();
    f.execute(10 * UNIT).unwrap();
    let ix = f.ix(
        relay_core::instruction::CloseTransactionRecord {},
        relay_core::accounts::CloseTransactionRecord {
            owner: f.agent.pubkey(),
            execution_account: f.ea,
            transaction_record: pda_record(&f.auth, 0),
            rent_payer: f.agent.pubkey(),
        },
    );
    let agent = f.agent.insecure_clone();
    assert_code(f.send(&[ix], &[&agent]), relay_err(RelayError::NotOwner));
}

#[test]
fn guardian_can_suspend_and_revoke() {
    let mut f = Fixture::ready();
    let guardian = f.guardian.insecure_clone();
    f.suspend_as(&guardian).unwrap();
    f.revoke_as(&guardian).unwrap();
    assert_eq!(f.agent_auth().status, AgentStatus::Revoked);
}

// =========================================================== negative: spending policy

#[test]
fn rejects_amount_over_per_transaction_limit() {
    let mut f = Fixture::ready();
    assert_code(f.execute(50 * UNIT + 1), relay_err(RelayError::ExceedsPerTransactionLimit));
    assert_code(f.execute(100 * UNIT), relay_err(RelayError::ExceedsPerTransactionLimit));
    // Nothing moved, nothing recorded, nonce unchanged.
    assert_eq!(f.token_balance(&f.vault_ta), 1_000 * UNIT);
    assert_eq!(f.agent_auth().next_nonce, 0);
    assert!(!f.exists(&pda_record(&f.auth, 0)));
}

#[test]
fn rejects_zero_amount() {
    let mut f = Fixture::ready();
    assert_code(f.execute(0), relay_err(RelayError::ZeroAmount));
}

#[test]
fn rejects_insufficient_vault_balance() {
    let mut f = Fixture::ready();
    let owner = f.owner.insecure_clone();
    let dest = f.owner_ta;
    f.withdraw_as(&owner, 990 * UNIT, &dest).unwrap();
    assert_code(f.execute(20 * UNIT), relay_err(RelayError::InsufficientVaultBalance));
}

// =========================================================== negative: agent status

#[test]
fn revoked_agent_is_rejected() {
    let mut f = Fixture::ready();
    f.execute(20 * UNIT).unwrap();
    let owner = f.owner.insecure_clone();
    f.revoke_as(&owner).unwrap();
    assert_code(f.execute(UNIT), relay_err(RelayError::AgentRevoked));
    // Revocation is terminal.
    assert_code(f.revoke_as(&owner), relay_err(RelayError::AgentRevoked));
    assert_code(f.update_agent(ops::TRANSFER, None), relay_err(RelayError::AgentRevoked));
    let agent = f.agent.pubkey();
    assert!(f.authorize_agent(&agent, ops::TRANSFER, None).is_err());
}

#[test]
fn renounced_agent_is_rejected() {
    let mut f = Fixture::ready();
    f.renounce().unwrap();
    assert_code(f.execute(UNIT), relay_err(RelayError::AgentRevoked));
}

#[test]
fn expired_agent_is_rejected() {
    let mut f = Fixture::ready();
    let expires = f.now() + 100;
    f.update_agent(ops::TRANSFER, Some(expires)).unwrap();
    f.execute(UNIT).unwrap();
    f.warp(100);
    assert_code(f.execute(UNIT), relay_err(RelayError::AgentExpired));
}

#[test]
fn suspended_account_rejects_agents() {
    let mut f = Fixture::ready();
    let guardian = f.guardian.insecure_clone();
    f.suspend_as(&guardian).unwrap();
    assert_code(f.execute(UNIT), relay_err(RelayError::AccountSuspended));
}

// =========================================================== negative: allowlists

#[test]
fn rejects_unapproved_recipient() {
    let mut f = Fixture::ready();
    let attacker = Keypair::new();
    let attacker_ta = Keypair::new().pubkey();
    let mint = f.mint;
    f.create_token_account(&attacker_ta, &mint, &attacker.pubkey(), 0);
    let agent = f.agent.insecure_clone();
    let mut p = ExecParams::new(&agent.pubkey(), UNIT);
    p.destination = Some(attacker_ta);
    assert_code(f.execute_with(&agent, p), relay_err(RelayError::RecipientNotApproved));
}

#[test]
fn removed_recipient_is_rejected() {
    let mut f = Fixture::ready();
    let r = f.recipient.pubkey();
    f.remove_recipient(&r).unwrap();
    assert_code(f.execute(UNIT), relay_err(RelayError::RecipientNotApproved));
}

#[test]
fn rejects_vault_as_destination() {
    let mut f = Fixture::ready();
    let agent = f.agent.insecure_clone();
    let mut p = ExecParams::new(&agent.pubkey(), UNIT);
    p.destination = Some(f.vault_ta);
    // Anchor 1.x rejects the duplicate mutable account before our handler runs; the handler's
    // own `InvalidDestination` check remains as defense in depth.
    assert_code_in(
        f.execute_with(&agent, p),
        &[
            anchor_err(AnchorError::ConstraintDuplicateMutableAccount),
            relay_err(RelayError::InvalidDestination),
        ],
    );
    assert_eq!(f.token_balance(&f.vault_ta), 1_000 * UNIT);
}

#[test]
fn rejects_destination_with_wrong_mint() {
    let mut f = Fixture::ready();
    let other_mint = Keypair::new().pubkey();
    f.create_mint(&other_mint, DECIMALS, token_program());
    let ta = Keypair::new().pubkey();
    let r = f.recipient.pubkey();
    f.create_token_account(&ta, &other_mint, &r, 0);
    let agent = f.agent.insecure_clone();
    let mut p = ExecParams::new(&agent.pubkey(), UNIT);
    p.destination = Some(ta);
    assert_code(f.execute_with(&agent, p), anchor_err(AnchorError::ConstraintTokenMint));
}

#[test]
fn rejects_when_token_program_not_approved() {
    let mut f = Fixture::ready();
    f.remove_program(&token_program()).unwrap();
    assert_code(f.execute(UNIT), relay_err(RelayError::ProgramNotApproved));
}

#[test]
fn rejects_substituted_token_program() {
    let mut f = Fixture::ready();
    let agent = f.agent.insecure_clone();
    let mut p = ExecParams::new(&agent.pubkey(), UNIT);
    p.token_program = Some(anchor_spl::token_2022::ID);
    assert_code(f.execute_with(&agent, p), anchor_err(AnchorError::InvalidProgramId));
}

#[test]
fn rejects_operation_not_permitted() {
    // No valid mask can drop TRANSFER in v1 (it is the only op), so an empty or unknown mask
    // must be refused at configuration time instead.
    let mut f = Fixture::ready();
    assert_code(f.update_agent(0, None), relay_err(RelayError::InvalidOperations));
    assert_code(f.update_agent(1 << 9, None), relay_err(RelayError::InvalidOperations));
}

#[test]
fn allowlist_validation() {
    let mut f = Fixture::ready();
    let r = f.recipient.pubkey();
    assert_code(f.add_recipient(&r), relay_err(RelayError::AlreadyApproved));
    let ea = f.ea;
    assert_code(f.add_recipient(&ea), relay_err(RelayError::InvalidDestination));
    assert_code(f.add_program(&Pubkey::new_unique()), relay_err(RelayError::UnsupportedProgram));
    assert_code(f.add_program(&token_program()), relay_err(RelayError::AlreadyApproved));
    assert_code(f.remove_recipient(&Pubkey::new_unique()), relay_err(RelayError::NotInAllowlist));

    for _ in 0..15 {
        f.add_recipient(&Pubkey::new_unique()).unwrap();
    }
    assert_code(f.add_recipient(&Pubkey::new_unique()), relay_err(RelayError::AllowlistFull));
}

// =========================================================== negative: replay

#[test]
fn rejects_reused_and_future_nonces() {
    let mut f = Fixture::ready();
    f.execute(UNIT).unwrap();
    let agent = f.agent.insecure_clone();

    let mut replay = ExecParams::new(&agent.pubkey(), UNIT);
    replay.nonce = Some(0);
    assert_code(f.execute_with(&agent, replay), relay_err(RelayError::InvalidNonce));

    let mut future = ExecParams::new(&agent.pubkey(), UNIT);
    future.nonce = Some(5);
    assert_code(f.execute_with(&agent, future), relay_err(RelayError::InvalidNonce));

    f.execute(UNIT).unwrap();
    assert_eq!(f.agent_auth().next_nonce, 2);
}

// =========================================================== negative: identity & substitution

#[test]
fn unauthorized_key_cannot_execute() {
    let mut f = Fixture::ready();
    let impostor = Keypair::new();
    f.svm.airdrop(&impostor.pubkey(), 1_000_000_000).unwrap();

    // Using its own (non-existent) authorization.
    let mut p = ExecParams::new(&impostor.pubkey(), UNIT);
    p.auth = Some(pda_agent(&f.ea, &impostor.pubkey()));
    assert_code(f.execute_with(&impostor, p), anchor_err(AnchorError::AccountNotInitialized));

    // Borrowing the real agent's authorization.
    let p = ExecParams::new(&impostor.pubkey(), UNIT);
    assert_code_in(
        f.execute_with(&impostor, p),
        &[anchor_err(AnchorError::ConstraintHasOne), anchor_err(AnchorError::ConstraintSeeds)],
    );
    assert_eq!(f.token_balance(&f.vault_ta), 1_000 * UNIT);
}

#[test]
fn agent_of_another_account_cannot_drain_this_one() {
    let mut f = Fixture::ready();

    // A second Execution Account (id 1) owned by the same owner, with its own agent.
    f.initialize(1, None).unwrap();
    let ea2 = pda_execution_account(&f.owner.pubkey(), 1);
    let other_agent = Keypair::new();
    f.svm.airdrop(&other_agent.pubkey(), 1_000_000_000).unwrap();
    let saved_ea = f.ea;
    f.ea = ea2;
    f.authorize_agent(&other_agent.pubkey(), ops::TRANSFER, None).unwrap();
    f.ea = saved_ea;
    let auth2 = pda_agent(&ea2, &other_agent.pubkey());

    // Other agent points at account #1's vault with its account-#2 authorization.
    let mut p = ExecParams::new(&other_agent.pubkey(), UNIT);
    p.auth = Some(auth2);
    assert_code_in(
        f.execute_with(&other_agent, p),
        &[
            anchor_err(AnchorError::ConstraintHasOne),
            anchor_err(AnchorError::ConstraintSeeds),
            anchor_err(AnchorError::AccountNotInitialized),
        ],
    );
    assert_eq!(f.token_balance(&f.vault_ta), 1_000 * UNIT);
}

#[test]
fn rejects_substituted_vault_token_account() {
    let mut f = Fixture::ready();
    let agent = f.agent.insecure_clone();
    let mut p = ExecParams::new(&agent.pubkey(), UNIT);
    p.vault_ta = Some(f.owner_ta);
    assert_code_in(
        f.execute_with(&agent, p),
        &[anchor_err(AnchorError::ConstraintAddress), anchor_err(AnchorError::ConstraintTokenOwner)],
    );
}

#[test]
fn rejects_policy_for_another_mint() {
    let mut f = Fixture::ready();
    let other_mint = Keypair::new().pubkey();
    f.create_mint(&other_mint, DECIMALS, token_program());
    let agent = f.agent.insecure_clone();
    let mut p = ExecParams::new(&agent.pubkey(), UNIT);
    p.mint = Some(other_mint);
    assert!(f.execute_with(&agent, p).is_err());
    assert_eq!(f.token_balance(&f.vault_ta), 1_000 * UNIT);
}

// =========================================================== negative: owner-only actions

#[test]
fn non_owner_cannot_withdraw() {
    let mut f = Fixture::ready();
    let agent = f.agent.insecure_clone();
    let dest = f.recipient_ta;
    assert_code(f.withdraw_as(&agent, UNIT, &dest), relay_err(RelayError::NotOwner));
    let guardian = f.guardian.insecure_clone();
    assert_code(f.withdraw_as(&guardian, UNIT, &dest), relay_err(RelayError::NotOwner));
}

#[test]
fn non_owner_cannot_authorize_agents() {
    let mut f = Fixture::ready();
    let agent = f.agent.insecure_clone();
    let new_agent = Pubkey::new_unique();
    assert_code(
        f.authorize_agent_as(&agent, &new_agent, ops::TRANSFER, None),
        relay_err(RelayError::NotOwner),
    );
}

#[test]
fn guardian_cannot_reactivate() {
    let mut f = Fixture::ready();
    let guardian = f.guardian.insecure_clone();
    f.suspend_as(&guardian).unwrap();
    assert_code(f.reactivate_as(&guardian), relay_err(RelayError::NotOwner));
}

#[test]
fn agent_cannot_suspend_or_revoke() {
    let mut f = Fixture::ready();
    let agent = f.agent.insecure_clone();
    assert_code(f.suspend_as(&agent), relay_err(RelayError::NotOwnerOrGuardian));
    assert_code(f.revoke_as(&agent), relay_err(RelayError::NotOwnerOrGuardian));
}

#[test]
fn reactivate_requires_suspended() {
    let mut f = Fixture::ready();
    let owner = f.owner.insecure_clone();
    assert_code(f.reactivate_as(&owner), relay_err(RelayError::AccountAlreadyActive));
}

// =========================================================== negative: configuration validation

#[test]
fn rejects_invalid_limits() {
    let mut f = Fixture::bare();
    f.initialize(0, None).unwrap();
    let mint = f.mint;
    f.register_asset(&mint).unwrap();
    let agent = f.agent.pubkey();
    f.authorize_agent(&agent, ops::TRANSFER, None).unwrap();
    assert_code(f.configure_policy(60, 50, 0), relay_err(RelayError::InvalidLimits));
    assert_code(f.configure_policy(0, 50, 0), relay_err(RelayError::InvalidLimits));
    f.configure_policy(50, 50, 0).unwrap();
    assert_code(f.update_spending_limit(51, 50, 0), relay_err(RelayError::InvalidLimits));
}

#[test]
fn rejects_invalid_agent_keys_and_expiry() {
    let mut f = Fixture::bare();
    f.initialize(0, None).unwrap();
    let owner = f.owner.pubkey();
    let ea = f.ea;
    assert_code(f.authorize_agent(&owner, ops::TRANSFER, None), relay_err(RelayError::InvalidAgent));
    assert_code(f.authorize_agent(&ea, ops::TRANSFER, None), relay_err(RelayError::InvalidAgent));
    let agent = f.agent.pubkey();
    let past = f.now();
    assert_code(f.authorize_agent(&agent, ops::TRANSFER, Some(past)), relay_err(RelayError::InvalidExpiration));
}

#[test]
fn rejects_invalid_guardian() {
    let mut f = Fixture::bare();
    let owner = f.owner.pubkey();
    assert_code(f.initialize(0, Some(owner)), relay_err(RelayError::InvalidGuardian));
}

#[test]
fn rejects_token_2022_mint() {
    let mut f = Fixture::bare();
    f.initialize(0, None).unwrap();
    let mint22 = Keypair::new().pubkey();
    f.create_mint(&mint22, DECIMALS, anchor_spl::token_2022::ID);
    assert_code(f.register_asset(&mint22), anchor_err(AnchorError::AccountOwnedByWrongProgram));
}

#[test]
fn policy_requires_registered_asset() {
    let mut f = Fixture::bare();
    f.initialize(0, None).unwrap();
    let agent = f.agent.pubkey();
    f.authorize_agent(&agent, ops::TRANSFER, None).unwrap();
    assert_code(f.configure_policy(50, 100, 0), anchor_err(AnchorError::AccountNotInitialized));
}

#[test]
fn register_asset_succeeds_when_ata_was_precreated() {
    // Griefing resistance: someone creates the vault ATA first.
    let mut f = Fixture::bare();
    f.initialize(0, None).unwrap();
    let (vault_ta, mint, ea) = (f.vault_ta, f.mint, f.ea);
    f.create_token_account(&vault_ta, &mint, &ea, 0);
    f.register_asset(&mint).unwrap();
}

#[test]
fn depositor_must_own_source_account() {
    let mut f = Fixture::ready();
    let thief = Keypair::new();
    f.svm.airdrop(&thief.pubkey(), 1_000_000_000).unwrap();
    let ix = f.ix(
        relay_core::instruction::Deposit { amount: UNIT },
        relay_core::accounts::Deposit {
            depositor: thief.pubkey(),
            execution_account: f.ea,
            vault: f.vault,
            mint: f.mint,
            vault_token_account: f.vault_ta,
            depositor_token_account: f.recipient_ta,
            token_program: token_program(),
        },
    );
    assert_code(f.send(&[ix], &[&thief]), anchor_err(AnchorError::ConstraintTokenOwner));
}

// =========================================================== payment purpose

#[test]
fn purpose_is_required_and_recorded() {
    let mut f = Fixture::ready();
    let agent = f.agent.insecure_clone();
    let mut p = ExecParams::new(&agent.pubkey(), UNIT);
    p.purpose = [0u8; 64];
    assert_code(f.execute_with(&agent, p), relay_err(RelayError::MissingPurpose));

    let mut p = ExecParams::new(&agent.pubkey(), 5 * UNIT);
    p.purpose = purpose("invoice #1042 - cloud hosting");
    f.execute_with(&agent, p).unwrap();
    let record: TransactionRecord = f.fetch(&pda_record(&f.auth, 0));
    assert_eq!(record.purpose, purpose("invoice #1042 - cloud hosting"));
    assert_eq!(record.intent_hash, [9u8; 32]);
    assert_eq!(record.outcome, relay_core::constants::OUTCOME_EXECUTED);
}

// =========================================================== approval escalation

#[test]
fn escalation_agent_asks_owner_approves() {
    let mut f = Fixture::ready();
    // 80 is above the agent's autonomous limit (50)...
    assert_code(f.execute(80 * UNIT), relay_err(RelayError::ExceedsPerTransactionLimit));
    // ...so it asks instead. Nothing moves yet.
    let nonce = f.request_transfer(80 * UNIT).unwrap();
    assert_eq!(nonce, 0);
    assert_eq!(f.token_balance(&f.vault_ta), 1_000 * UNIT);
    assert_eq!(f.agent_auth().next_nonce, 1);
    let req: ExecutionRequest = f.fetch(&pda_request(&f.auth, 0));
    assert_eq!((req.amount, req.destination), (80 * UNIT, f.recipient_ta));
    assert_eq!(req.purpose, purpose("invoice #1042"));

    // The agent cannot approve its own request.
    let agent = f.agent.insecure_clone();
    let dest = f.recipient_ta;
    assert_code(f.approve_as(&agent, 0, &dest), relay_err(RelayError::NotOwner));

    // Owner approves: tokens move, request closes (rent back to agent), record written.
    let agent_lamports = f.lamports(&f.agent.pubkey());
    let request_rent = f.lamports(&pda_request(&f.auth, 0));
    f.approve(0).unwrap();
    assert_eq!(f.token_balance(&f.recipient_ta), 80 * UNIT);
    assert_eq!(f.token_balance(&f.vault_ta), 920 * UNIT);
    assert!(!f.exists(&pda_request(&f.auth, 0)));
    assert_eq!(f.lamports(&f.agent.pubkey()), agent_lamports + request_rent);
    let record: TransactionRecord = f.fetch(&pda_record(&f.auth, 0));
    assert_eq!(record.outcome, relay_core::constants::OUTCOME_APPROVED_BY_OWNER);
    assert_eq!(record.purpose, purpose("invoice #1042"));
    assert_eq!(record.rent_payer, f.owner.pubkey());

    // Approved spend counts toward the agent's day: 80 spent, 20 left of 100.
    assert_eq!(f.policy_state().spent_in_window, 80 * UNIT);
    assert_code(f.execute(21 * UNIT), relay_err(RelayError::ExceedsDailyLimit));
    f.execute(20 * UNIT).unwrap();
    // The direct execution used the next nonce.
    let record: TransactionRecord = f.fetch(&pda_record(&f.auth, 1));
    assert_eq!(record.outcome, relay_core::constants::OUTCOME_EXECUTED);
}

#[test]
fn escalation_request_validation() {
    let mut f = Fixture::ready();
    assert_code(f.request_transfer(500 * UNIT + 1), relay_err(RelayError::ExceedsApprovalLimit));
    assert_code(f.request_transfer(0), relay_err(RelayError::ZeroAmount));
    assert_code(
        f.request_transfer_with(80 * UNIT, [0u8; 64], 3_600),
        relay_err(RelayError::MissingPurpose),
    );
    assert_code(
        f.request_transfer_with(80 * UNIT, purpose("x"), 59),
        relay_err(RelayError::InvalidRequestTtl),
    );
    assert_code(
        f.request_transfer_with(80 * UNIT, purpose("x"), 7 * 86_400 + 1),
        relay_err(RelayError::InvalidRequestTtl),
    );
    // Same recipient/program rules as direct execution.
    let r = f.recipient.pubkey();
    f.remove_recipient(&r).unwrap();
    assert_code(f.request_transfer(80 * UNIT), relay_err(RelayError::RecipientNotApproved));
}

#[test]
fn escalation_disabled_when_approval_limit_is_zero() {
    let mut f = Fixture::ready();
    f.update_spending_limit(50 * UNIT, 100 * UNIT, 0).unwrap();
    assert_code(f.request_transfer(80 * UNIT), relay_err(RelayError::EscalationDisabled));
    // approval_limit must exceed max_per_tx when enabled.
    assert_code(
        f.update_spending_limit(50 * UNIT, 100 * UNIT, 50 * UNIT),
        relay_err(RelayError::InvalidLimits),
    );
}

#[test]
fn owner_or_guardian_can_deny() {
    let mut f = Fixture::ready();
    let n0 = f.request_transfer(80 * UNIT).unwrap();
    let n1 = f.request_transfer(90 * UNIT).unwrap();

    let agent = f.agent.insecure_clone();
    assert_code(f.deny_as(&agent, n0), relay_err(RelayError::NotOwnerOrGuardian));

    let owner = f.owner.insecure_clone();
    f.deny_as(&owner, n0).unwrap();
    let guardian = f.guardian.insecure_clone();
    f.deny_as(&guardian, n1).unwrap();

    assert!(!f.exists(&pda_request(&f.auth, n0)));
    assert!(!f.exists(&pda_request(&f.auth, n1)));
    assert_eq!(f.token_balance(&f.vault_ta), 1_000 * UNIT);
    // A denied request can not be approved.
    assert_code(f.approve(n0), anchor_err(AnchorError::AccountNotInitialized));
}

#[test]
fn expired_request_cannot_be_approved() {
    let mut f = Fixture::ready();
    let n = f.request_transfer_with(80 * UNIT, purpose("short-lived"), 60).unwrap();
    f.warp(60);
    assert_code(f.approve(n), relay_err(RelayError::RequestExpired));
    let owner = f.owner.insecure_clone();
    f.deny_as(&owner, n).unwrap(); // cleanup still works
}

#[test]
fn approval_rechecks_agent_and_account_state() {
    let mut f = Fixture::ready();
    let n = f.request_transfer(80 * UNIT).unwrap();

    let owner = f.owner.insecure_clone();
    f.suspend_as(&owner).unwrap();
    assert_code(f.approve(n), relay_err(RelayError::AccountSuspended));
    f.reactivate_as(&owner).unwrap();

    f.revoke_as(&owner).unwrap();
    assert_code(f.approve(n), relay_err(RelayError::AgentRevoked));
    assert_eq!(f.token_balance(&f.vault_ta), 1_000 * UNIT);
}

#[test]
fn approval_must_pay_the_requested_destination() {
    let mut f = Fixture::ready();
    let n = f.request_transfer(80 * UNIT).unwrap();
    let owner = f.owner.insecure_clone();
    let wrong = f.owner_ta;
    assert_code(f.approve_as(&owner, n, &wrong), relay_err(RelayError::RequestMismatch));
}

#[test]
fn approval_rechecks_recipient_allowlist() {
    let mut f = Fixture::ready();
    let n = f.request_transfer(80 * UNIT).unwrap();
    let r = f.recipient.pubkey();
    f.remove_recipient(&r).unwrap();
    assert_code(f.approve(n), relay_err(RelayError::RecipientNotApproved));
}

// =========================================================== circuit breaker

#[test]
fn circuit_breaker_freezes_account_instead_of_overspending() {
    let mut f = Fixture::ready();
    f.configure_breaker(60 * UNIT).unwrap();

    f.execute(50 * UNIT).unwrap();
    // 50 + 20 > 60: the transaction SUCCEEDS but moves nothing and freezes the account.
    f.execute(20 * UNIT).unwrap();
    assert_eq!(f.token_balance(&f.recipient_ta), 50 * UNIT);
    assert_eq!(f.token_balance(&f.vault_ta), 950 * UNIT);
    assert_eq!(f.execution_account().status, AccountStatus::Suspended);

    let record: TransactionRecord = f.fetch(&pda_record(&f.auth, 1));
    assert_eq!(record.outcome, relay_core::constants::OUTCOME_BLOCKED_BY_BREAKER);
    assert_eq!(record.amount, 20 * UNIT);
    assert_eq!(f.agent_auth().next_nonce, 2);
    // The agent's own spend counter only includes what actually moved.
    assert_eq!(f.policy_state().spent_in_window, 50 * UNIT);

    // Frozen for every agent until the owner acts.
    assert_code(f.execute(UNIT), relay_err(RelayError::AccountSuspended));

    // Owner reviews, resets the breaker, reactivates.
    let owner = f.owner.insecure_clone();
    f.configure_breaker(60 * UNIT).unwrap();
    f.reactivate_as(&owner).unwrap();
    f.execute(20 * UNIT).unwrap();
    assert_eq!(f.token_balance(&f.recipient_ta), 70 * UNIT);
}

#[test]
fn circuit_breaker_counts_all_agents() {
    let mut f = Fixture::ready();
    f.configure_breaker(60 * UNIT).unwrap();

    // A second agent on the same account, same mint, same recipient.
    let agent2 = Keypair::new();
    f.svm.airdrop(&agent2.pubkey(), 1_000_000_000).unwrap();
    f.authorize_agent(&agent2.pubkey(), ops::TRANSFER, None).unwrap();
    let r = f.recipient.pubkey();
    f.add_recipient_for(&agent2.pubkey(), &r).unwrap();
    f.add_program_for(&agent2.pubkey(), &token_program()).unwrap();
    f.configure_policy_for(&agent2.pubkey(), 50 * UNIT, 100 * UNIT, 0).unwrap();

    f.execute(40 * UNIT).unwrap();
    let auth2 = pda_agent(&f.ea, &agent2.pubkey());
    let mut p = ExecParams::new(&agent2.pubkey(), 30 * UNIT);
    p.auth = Some(auth2);
    p.policy = Some(pda_policy(&auth2, &f.mint));
    f.execute_with(&agent2, p).unwrap(); // trips: 40 + 30 > 60
    assert_eq!(f.execution_account().status, AccountStatus::Suspended);
    assert_eq!(f.token_balance(&f.recipient_ta), 40 * UNIT);
}

#[test]
fn circuit_breaker_is_owner_only_and_resets_window() {
    let mut f = Fixture::ready();
    let guardian = f.guardian.insecure_clone();
    assert_code(f.configure_breaker_as(&guardian, 10), relay_err(RelayError::NotOwner));
    f.configure_breaker(60 * UNIT).unwrap();
    f.execute(50 * UNIT).unwrap();
    f.warp(WINDOW_SECONDS);
    f.execute(50 * UNIT).unwrap(); // new window for both the agent limits and the breaker
    let vault: VaultAccount = f.fetch(&f.vault);
    assert_eq!(vault.breaker_spent, 50 * UNIT);
    assert_eq!(f.execution_account().status, AccountStatus::Active);
}
