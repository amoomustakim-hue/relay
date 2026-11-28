//! Shared LiteSVM fixture for RELAY Core tests.
//!
//! Loads the compiled program from `target/deploy/relay_core.so` (run `anchor build` first),
//! creates a 6-decimal test mint ("dUSDC"), and sets up a fully configured Execution Account:
//! 1,000 dUSDC deposited, one agent with max 50 / day 100, one approved recipient.

#![allow(dead_code)]

use anchor_lang::{
    prelude::{Clock, Pubkey},
    solana_program::{instruction::Instruction, system_program},
    AccountDeserialize, InstructionData, ToAccountMetas,
};
use litesvm::LiteSVM;
use solana_account::Account;
use solana_keypair::Keypair;
use solana_message::{Message, VersionedMessage};
use solana_signer::Signer;
use solana_transaction::versioned::VersionedTransaction;

use relay_core::{constants::*, state::*};

pub const DECIMALS: u8 = 6;
pub const UNIT: u64 = 1_000_000;
pub const T0: i64 = 1_750_000_000;

pub fn token_program() -> Pubkey {
    anchor_spl::token::ID
}
pub fn ata_program() -> Pubkey {
    anchor_spl::associated_token::ID
}
pub fn ata(owner: &Pubkey, mint: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(
        &[owner.as_ref(), token_program().as_ref(), mint.as_ref()],
        &ata_program(),
    )
    .0
}

pub fn pda_execution_account(creator: &Pubkey, id: u64) -> Pubkey {
    Pubkey::find_program_address(
        &[EXECUTION_ACCOUNT_SEED, creator.as_ref(), &id.to_le_bytes()],
        &relay_core::ID,
    )
    .0
}
pub fn pda_vault(ea: &Pubkey, mint: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(&[VAULT_SEED, ea.as_ref(), mint.as_ref()], &relay_core::ID).0
}
pub fn pda_agent(ea: &Pubkey, agent: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(&[AGENT_SEED, ea.as_ref(), agent.as_ref()], &relay_core::ID).0
}
pub fn pda_policy(auth: &Pubkey, mint: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(&[POLICY_SEED, auth.as_ref(), mint.as_ref()], &relay_core::ID).0
}
pub fn pda_record(auth: &Pubkey, nonce: u64) -> Pubkey {
    Pubkey::find_program_address(&[RECORD_SEED, auth.as_ref(), &nonce.to_le_bytes()], &relay_core::ID).0
}

pub fn purpose(s: &str) -> [u8; 64] {
    let mut p = [0u8; 64];
    p[..s.len()].copy_from_slice(s.as_bytes());
    p
}
pub fn pda_request(auth: &Pubkey, nonce: u64) -> Pubkey {
    Pubkey::find_program_address(&[REQUEST_SEED, auth.as_ref(), &nonce.to_le_bytes()], &relay_core::ID).0
}

pub fn label(s: &str) -> [u8; 32] {
    let mut l = [0u8; 32];
    l[..s.len()].copy_from_slice(s.as_bytes());
    l
}

/// Extract the custom program error code from a failed transaction's debug output.
pub fn custom_code(err: &str) -> Option<u32> {
    let start = err.find("Custom(")? + "Custom(".len();
    let end = start + err[start..].find(')')?;
    err[start..end].parse().ok()
}

pub fn relay_err(e: relay_core::errors::RelayError) -> u32 {
    anchor_lang::error::ERROR_CODE_OFFSET + e as u32
}
pub fn anchor_err(e: anchor_lang::error::ErrorCode) -> u32 {
    e as u32
}

#[track_caller]
pub fn assert_code<T>(res: Result<T, String>, expected: u32) {
    match res {
        Ok(_) => panic!("expected failure with code {expected}, but transaction succeeded"),
        Err(e) => assert_eq!(custom_code(&e), Some(expected), "unexpected error: {e}"),
    }
}

#[track_caller]
pub fn assert_code_in<T>(res: Result<T, String>, expected: &[u32]) {
    match res {
        Ok(_) => panic!("expected failure with one of {expected:?}, but transaction succeeded"),
        Err(e) => {
            let c = custom_code(&e);
            assert!(c.map_or(false, |c| expected.contains(&c)), "unexpected error: {e}");
        }
    }
}

pub struct Fixture {
    pub svm: LiteSVM,
    pub owner: Keypair,
    pub guardian: Keypair,
    pub agent: Keypair,
    pub recipient: Keypair,
    pub mint: Pubkey,
    pub owner_ta: Pubkey,
    pub recipient_ta: Pubkey,
    pub ea: Pubkey,
    pub vault: Pubkey,
    pub vault_ta: Pubkey,
    pub auth: Pubkey,
    pub policy: Pubkey,
}

impl Fixture {
    /// Program loaded, mint created, owner funded. No RELAY accounts yet.
    pub fn bare() -> Self {
        let mut svm = LiteSVM::new();
        let bytes = include_bytes!(concat!(env!("CARGO_MANIFEST_DIR"), "/../../target/deploy/relay_core.so"));
        svm.add_program(relay_core::ID, bytes).unwrap();

        let mut clock = svm.get_sysvar::<Clock>();
        clock.unix_timestamp = T0;
        svm.set_sysvar::<Clock>(&clock);

        let owner = Keypair::new();
        let guardian = Keypair::new();
        let agent = Keypair::new();
        let recipient = Keypair::new();
        for k in [&owner, &guardian, &agent, &recipient] {
            svm.airdrop(&k.pubkey(), 10_000_000_000).unwrap();
        }

        let mint = Keypair::new().pubkey();
        let ea = pda_execution_account(&owner.pubkey(), 0);
        let auth = pda_agent(&ea, &agent.pubkey());
        let mut f = Fixture {
            owner_ta: Keypair::new().pubkey(),
            recipient_ta: Keypair::new().pubkey(),
            vault: pda_vault(&ea, &mint),
            vault_ta: ata(&ea, &mint),
            policy: pda_policy(&auth, &mint),
            svm,
            owner,
            guardian,
            agent,
            recipient,
            mint,
            ea,
            auth,
        };
        let owner_pk = f.owner.pubkey();
        let recipient_pk = f.recipient.pubkey();
        f.create_mint(&mint, DECIMALS, token_program());
        f.create_token_account(&f.owner_ta.clone(), &mint, &owner_pk, 1_000 * UNIT);
        f.create_token_account(&f.recipient_ta.clone(), &mint, &recipient_pk, 0);
        f
    }

    /// Fully configured account: 1,000 deposited, agent with max 50 / day 100,
    /// recipient approved, SPL Token program approved.
    pub fn ready() -> Self {
        let mut f = Self::bare();
        let guardian = f.guardian.pubkey();
        f.initialize(0, Some(guardian)).unwrap();
        f.register_asset(&f.mint.clone()).unwrap();
        f.deposit(1_000 * UNIT).unwrap();
        let agent = f.agent.pubkey();
        f.authorize_agent(&agent, relay_policies::ops::TRANSFER, None).unwrap();
        let r = f.recipient.pubkey();
        f.add_recipient(&r).unwrap();
        f.add_program(&token_program()).unwrap();
        f.configure_policy(50 * UNIT, 100 * UNIT, 500 * UNIT).unwrap();
        f
    }

    // ------------------------------------------------------------ raw helpers

    pub fn send(&mut self, ixs: &[Instruction], signers: &[&Keypair]) -> Result<(), String> {
        let payer = signers[0].pubkey();
        let blockhash = self.svm.latest_blockhash();
        let msg = Message::new_with_blockhash(ixs, Some(&payer), &blockhash);
        let tx = VersionedTransaction::try_new(VersionedMessage::Legacy(msg), signers)
            .map_err(|e| format!("signing: {e:?}"))?;
        let res = self.svm.send_transaction(tx);
        self.svm.expire_blockhash();
        res.map(|_| ()).map_err(|e| format!("{:?} | logs: {:?}", e.err, e.meta.logs))
    }

    pub fn now(&self) -> i64 {
        self.svm.get_sysvar::<Clock>().unix_timestamp
    }

    pub fn warp(&mut self, seconds: i64) {
        let mut clock = self.svm.get_sysvar::<Clock>();
        clock.unix_timestamp += seconds;
        self.svm.set_sysvar::<Clock>(&clock);
    }

    pub fn create_mint(&mut self, mint: &Pubkey, decimals: u8, owner_program: Pubkey) {
        let mut d = vec![0u8; 82];
        d[0..4].copy_from_slice(&1u32.to_le_bytes());
        d[4..36].copy_from_slice(self.owner.pubkey().as_ref());
        d[36..44].copy_from_slice(&u64::MAX.to_le_bytes());
        d[44] = decimals;
        d[45] = 1;
        self.put(mint, d, owner_program);
    }

    pub fn create_token_account(&mut self, address: &Pubkey, mint: &Pubkey, owner: &Pubkey, amount: u64) {
        let mut d = vec![0u8; 165];
        d[0..32].copy_from_slice(mint.as_ref());
        d[32..64].copy_from_slice(owner.as_ref());
        d[64..72].copy_from_slice(&amount.to_le_bytes());
        d[108] = 1; // AccountState::Initialized
        self.put(address, d, token_program());
    }

    fn put(&mut self, address: &Pubkey, data: Vec<u8>, owner: Pubkey) {
        let lamports = self.svm.minimum_balance_for_rent_exemption(data.len());
        self.svm
            .set_account(*address, Account { lamports, data, owner, executable: false, rent_epoch: 0 })
            .unwrap();
    }

    pub fn token_balance(&self, address: &Pubkey) -> u64 {
        let a = self.svm.get_account(address).expect("token account exists");
        u64::from_le_bytes(a.data[64..72].try_into().unwrap())
    }

    pub fn lamports(&self, address: &Pubkey) -> u64 {
        self.svm.get_account(address).map_or(0, |a| a.lamports)
    }

    pub fn exists(&self, address: &Pubkey) -> bool {
        self.svm.get_account(address).map_or(false, |a| a.lamports > 0)
    }

    pub fn fetch<T: AccountDeserialize>(&self, address: &Pubkey) -> T {
        let a = self.svm.get_account(address).expect("account exists");
        T::try_deserialize(&mut a.data.as_slice()).expect("deserialize")
    }

    pub fn execution_account(&self) -> ExecutionAccount {
        self.fetch(&self.ea)
    }
    pub fn agent_auth(&self) -> AgentAuthorization {
        self.fetch(&self.auth)
    }
    pub fn policy_state(&self) -> ExecutionPolicy {
        self.fetch(&self.policy)
    }

    // ------------------------------------------------------------ instruction builders

    pub fn ix(&self, data: impl InstructionData, accounts: impl ToAccountMetas) -> Instruction {
        Instruction::new_with_bytes(relay_core::ID, &data.data(), accounts.to_account_metas(None))
    }

    pub fn initialize(&mut self, id: u64, guardian: Option<Pubkey>) -> Result<(), String> {
        let ix = self.ix(
            relay_core::instruction::InitializeExecutionAccount { account_id: id, guardian },
            relay_core::accounts::InitializeExecutionAccount {
                creator: self.owner.pubkey(),
                execution_account: pda_execution_account(&self.owner.pubkey(), id),
                system_program: system_program::ID,
            },
        );
        let owner = self.owner.insecure_clone();
        self.send(&[ix], &[&owner])
    }

    pub fn register_asset_ix(&self, owner: &Pubkey, mint: &Pubkey) -> Instruction {
        self.ix(
            relay_core::instruction::RegisterAsset {},
            relay_core::accounts::RegisterAsset {
                owner: *owner,
                execution_account: self.ea,
                mint: *mint,
                vault: pda_vault(&self.ea, mint),
                vault_token_account: ata(&self.ea, mint),
                token_program: token_program(),
                associated_token_program: ata_program(),
                system_program: system_program::ID,
            },
        )
    }

    pub fn register_asset(&mut self, mint: &Pubkey) -> Result<(), String> {
        let ix = self.register_asset_ix(&self.owner.pubkey(), mint);
        let owner = self.owner.insecure_clone();
        self.send(&[ix], &[&owner])
    }

    pub fn deposit(&mut self, amount: u64) -> Result<(), String> {
        let ix = self.ix(
            relay_core::instruction::Deposit { amount },
            relay_core::accounts::Deposit {
                depositor: self.owner.pubkey(),
                execution_account: self.ea,
                vault: self.vault,
                mint: self.mint,
                vault_token_account: self.vault_ta,
                depositor_token_account: self.owner_ta,
                token_program: token_program(),
            },
        );
        let owner = self.owner.insecure_clone();
        self.send(&[ix], &[&owner])
    }

    pub fn withdraw_as(&mut self, signer: &Keypair, amount: u64, destination: &Pubkey) -> Result<(), String> {
        let ix = self.ix(
            relay_core::instruction::Withdraw { amount },
            relay_core::accounts::Withdraw {
                owner: signer.pubkey(),
                execution_account: self.ea,
                vault: self.vault,
                mint: self.mint,
                vault_token_account: self.vault_ta,
                destination: *destination,
                token_program: token_program(),
            },
        );
        self.send(&[ix], &[signer])
    }

    pub fn authorize_agent_as(
        &mut self,
        signer: &Keypair,
        agent: &Pubkey,
        allowed_ops: u16,
        expires_at: Option<i64>,
    ) -> Result<(), String> {
        let ix = self.ix(
            relay_core::instruction::AuthorizeAgent { agent: *agent, label: label("test-agent"), allowed_ops, expires_at },
            relay_core::accounts::AuthorizeAgent {
                owner: signer.pubkey(),
                execution_account: self.ea,
                agent_authorization: pda_agent(&self.ea, agent),
                system_program: system_program::ID,
            },
        );
        self.send(&[ix], &[signer])
    }

    pub fn authorize_agent(&mut self, agent: &Pubkey, allowed_ops: u16, expires_at: Option<i64>) -> Result<(), String> {
        let owner = self.owner.insecure_clone();
        self.authorize_agent_as(&owner, agent, allowed_ops, expires_at)
    }

    fn configure_agent_accounts(&self, signer: &Pubkey, agent: &Pubkey) -> relay_core::accounts::ConfigureAgent {
        relay_core::accounts::ConfigureAgent {
            owner: *signer,
            execution_account: self.ea,
            agent_authorization: pda_agent(&self.ea, agent),
        }
    }

    pub fn add_recipient_for(&mut self, agent: &Pubkey, recipient: &Pubkey) -> Result<(), String> {
        let ix = self.ix(
            relay_core::instruction::AddApprovedRecipient { recipient: *recipient },
            self.configure_agent_accounts(&self.owner.pubkey(), agent),
        );
        let owner = self.owner.insecure_clone();
        self.send(&[ix], &[&owner])
    }

    pub fn add_recipient(&mut self, recipient: &Pubkey) -> Result<(), String> {
        let agent = self.agent.pubkey();
        self.add_recipient_for(&agent, recipient)
    }

    pub fn remove_recipient(&mut self, recipient: &Pubkey) -> Result<(), String> {
        let ix = self.ix(
            relay_core::instruction::RemoveApprovedRecipient { recipient: *recipient },
            self.configure_agent_accounts(&self.owner.pubkey(), &self.agent.pubkey()),
        );
        let owner = self.owner.insecure_clone();
        self.send(&[ix], &[&owner])
    }

    pub fn add_program_for(&mut self, agent: &Pubkey, program: &Pubkey) -> Result<(), String> {
        let ix = self.ix(
            relay_core::instruction::AddApprovedProgram { program: *program },
            self.configure_agent_accounts(&self.owner.pubkey(), agent),
        );
        let owner = self.owner.insecure_clone();
        self.send(&[ix], &[&owner])
    }

    pub fn add_program(&mut self, program: &Pubkey) -> Result<(), String> {
        let agent = self.agent.pubkey();
        self.add_program_for(&agent, program)
    }

    pub fn remove_program(&mut self, program: &Pubkey) -> Result<(), String> {
        let ix = self.ix(
            relay_core::instruction::RemoveApprovedProgram { program: *program },
            self.configure_agent_accounts(&self.owner.pubkey(), &self.agent.pubkey()),
        );
        let owner = self.owner.insecure_clone();
        self.send(&[ix], &[&owner])
    }

    pub fn update_agent(&mut self, allowed_ops: u16, expires_at: Option<i64>) -> Result<(), String> {
        let ix = self.ix(
            relay_core::instruction::UpdateAgent { allowed_ops, expires_at },
            self.configure_agent_accounts(&self.owner.pubkey(), &self.agent.pubkey()),
        );
        let owner = self.owner.insecure_clone();
        self.send(&[ix], &[&owner])
    }

    pub fn configure_policy_for(&mut self, agent: &Pubkey, max_per_tx: u64, daily_limit: u64, approval_limit: u64) -> Result<(), String> {
        let auth = pda_agent(&self.ea, agent);
        let ix = self.ix(
            relay_core::instruction::ConfigurePolicy { max_per_tx, daily_limit, approval_limit },
            relay_core::accounts::ConfigurePolicy {
                owner: self.owner.pubkey(),
                execution_account: self.ea,
                agent_authorization: auth,
                vault: self.vault,
                mint: self.mint,
                execution_policy: pda_policy(&auth, &self.mint),
                system_program: system_program::ID,
            },
        );
        let owner = self.owner.insecure_clone();
        self.send(&[ix], &[&owner])
    }

    pub fn configure_policy(&mut self, max_per_tx: u64, daily_limit: u64, approval_limit: u64) -> Result<(), String> {
        let agent = self.agent.pubkey();
        self.configure_policy_for(&agent, max_per_tx, daily_limit, approval_limit)
    }

    pub fn update_spending_limit(&mut self, max_per_tx: u64, daily_limit: u64, approval_limit: u64) -> Result<(), String> {
        let ix = self.ix(
            relay_core::instruction::UpdateSpendingLimit { max_per_tx, daily_limit, approval_limit },
            relay_core::accounts::UpdateSpendingLimit {
                owner: self.owner.pubkey(),
                execution_account: self.ea,
                agent_authorization: self.auth,
                execution_policy: self.policy,
            },
        );
        let owner = self.owner.insecure_clone();
        self.send(&[ix], &[&owner])
    }

    pub fn revoke_as(&mut self, signer: &Keypair) -> Result<(), String> {
        let ix = self.ix(
            relay_core::instruction::RevokeAgent {},
            relay_core::accounts::RevokeAgent {
                authority: signer.pubkey(),
                execution_account: self.ea,
                agent_authorization: self.auth,
            },
        );
        self.send(&[ix], &[signer])
    }

    pub fn renounce(&mut self) -> Result<(), String> {
        let ix = self.ix(
            relay_core::instruction::RenounceAgent {},
            relay_core::accounts::RenounceAgent { agent: self.agent.pubkey(), agent_authorization: self.auth },
        );
        let agent = self.agent.insecure_clone();
        self.send(&[ix], &[&agent])
    }

    pub fn suspend_as(&mut self, signer: &Keypair) -> Result<(), String> {
        let ix = self.ix(
            relay_core::instruction::SuspendExecutionAccount {},
            relay_core::accounts::OwnerOrGuardian { authority: signer.pubkey(), execution_account: self.ea },
        );
        self.send(&[ix], &[signer])
    }

    pub fn reactivate_as(&mut self, signer: &Keypair) -> Result<(), String> {
        let ix = self.ix(
            relay_core::instruction::ReactivateExecutionAccount {},
            relay_core::accounts::OwnerOnly { owner: signer.pubkey(), execution_account: self.ea },
        );
        self.send(&[ix], &[signer])
    }

    pub fn propose_owner(&mut self, new_owner: &Pubkey) -> Result<(), String> {
        let ix = self.ix(
            relay_core::instruction::ProposeOwner { new_owner: *new_owner },
            relay_core::accounts::OwnerOnly { owner: self.owner.pubkey(), execution_account: self.ea },
        );
        let owner = self.owner.insecure_clone();
        self.send(&[ix], &[&owner])
    }

    pub fn accept_owner_as(&mut self, signer: &Keypair) -> Result<(), String> {
        let ix = self.ix(
            relay_core::instruction::AcceptOwner {},
            relay_core::accounts::AcceptOwner { new_owner: signer.pubkey(), execution_account: self.ea },
        );
        self.send(&[ix], &[signer])
    }

    /// Fully customizable execute_transfer instruction.
    pub fn execute_ix(&self, p: &ExecParams) -> Instruction {
        let auth = p.auth.unwrap_or(self.auth);
        let next_nonce = self
            .svm
            .get_account(&auth)
            .and_then(|a| AgentAuthorization::try_deserialize(&mut a.data.as_slice()).ok())
            .map_or(0, |a| a.next_nonce);
        self.ix(
            relay_core::instruction::ExecuteTransfer {
                amount: p.amount,
                nonce: p.nonce.unwrap_or(next_nonce),
                request_id: [7u8; 16],
                purpose: p.purpose,
                intent_hash: [9u8; 32],
            },
            relay_core::accounts::ExecuteTransfer {
                agent: p.agent,
                payer: p.agent,
                execution_account: p.ea.unwrap_or(self.ea),
                agent_authorization: auth,
                execution_policy: p.policy.unwrap_or(self.policy),
                vault: p.vault.unwrap_or(self.vault),
                mint: p.mint.unwrap_or(self.mint),
                vault_token_account: p.vault_ta.unwrap_or(self.vault_ta),
                destination: p.destination.unwrap_or(self.recipient_ta),
                transaction_record: pda_record(&auth, next_nonce),
                token_program: p.token_program.unwrap_or(token_program()),
                system_program: system_program::ID,
            },
        )
    }

    pub fn execute_with(&mut self, signer: &Keypair, p: ExecParams) -> Result<(), String> {
        let ix = self.execute_ix(&p);
        self.send(&[ix], &[signer])
    }

    /// The agent transfers `amount` to the approved recipient with the correct nonce.
    pub fn execute(&mut self, amount: u64) -> Result<(), String> {
        let agent = self.agent.insecure_clone();
        let p = ExecParams::new(&agent.pubkey(), amount);
        self.execute_with(&agent, p)
    }

    // ------------------------------------------------------------ escalation & breaker

    pub fn request_transfer_with(&mut self, amount: u64, purpose_bytes: [u8; 64], ttl_seconds: u32) -> Result<u64, String> {
        let nonce = self.agent_auth().next_nonce;
        let ix = self.ix(
            relay_core::instruction::RequestTransfer {
                amount,
                nonce,
                request_id: [3u8; 16],
                purpose: purpose_bytes,
                intent_hash: [0u8; 32],
                ttl_seconds,
            },
            relay_core::accounts::RequestTransfer {
                agent: self.agent.pubkey(),
                payer: self.agent.pubkey(),
                execution_account: self.ea,
                agent_authorization: self.auth,
                execution_policy: self.policy,
                vault: self.vault,
                mint: self.mint,
                vault_token_account: self.vault_ta,
                destination: self.recipient_ta,
                execution_request: pda_request(&self.auth, nonce),
                token_program: token_program(),
                system_program: system_program::ID,
            },
        );
        let agent = self.agent.insecure_clone();
        self.send(&[ix], &[&agent]).map(|_| nonce)
    }

    pub fn request_transfer(&mut self, amount: u64) -> Result<u64, String> {
        self.request_transfer_with(amount, purpose("invoice #1042"), 3_600)
    }

    pub fn approve_as(&mut self, signer: &Keypair, nonce: u64, destination: &Pubkey) -> Result<(), String> {
        let ix = self.ix(
            relay_core::instruction::ApproveRequest {},
            relay_core::accounts::ApproveRequest {
                owner: signer.pubkey(),
                execution_account: self.ea,
                agent_authorization: self.auth,
                execution_policy: self.policy,
                vault: self.vault,
                mint: self.mint,
                vault_token_account: self.vault_ta,
                destination: *destination,
                execution_request: pda_request(&self.auth, nonce),
                transaction_record: pda_record(&self.auth, nonce),
                rent_payer: self.agent.pubkey(),
                token_program: token_program(),
                system_program: system_program::ID,
            },
        );
        self.send(&[ix], &[signer])
    }

    pub fn approve(&mut self, nonce: u64) -> Result<(), String> {
        let owner = self.owner.insecure_clone();
        let dest = self.recipient_ta;
        self.approve_as(&owner, nonce, &dest)
    }

    pub fn deny_as(&mut self, signer: &Keypair, nonce: u64) -> Result<(), String> {
        let ix = self.ix(
            relay_core::instruction::DenyRequest {},
            relay_core::accounts::DenyRequest {
                authority: signer.pubkey(),
                execution_account: self.ea,
                execution_request: pda_request(&self.auth, nonce),
                rent_payer: self.agent.pubkey(),
            },
        );
        self.send(&[ix], &[signer])
    }

    pub fn configure_breaker_as(&mut self, signer: &Keypair, limit: u64) -> Result<(), String> {
        let ix = self.ix(
            relay_core::instruction::ConfigureCircuitBreaker { limit },
            relay_core::accounts::ConfigureCircuitBreaker {
                owner: signer.pubkey(),
                execution_account: self.ea,
                vault: self.vault,
            },
        );
        self.send(&[ix], &[signer])
    }

    pub fn configure_breaker(&mut self, limit: u64) -> Result<(), String> {
        let owner = self.owner.insecure_clone();
        self.configure_breaker_as(&owner, limit)
    }
}

#[derive(Clone)]
pub struct ExecParams {
    pub agent: Pubkey,
    pub amount: u64,
    pub nonce: Option<u64>,
    pub ea: Option<Pubkey>,
    pub auth: Option<Pubkey>,
    pub policy: Option<Pubkey>,
    pub vault: Option<Pubkey>,
    pub mint: Option<Pubkey>,
    pub vault_ta: Option<Pubkey>,
    pub destination: Option<Pubkey>,
    pub token_program: Option<Pubkey>,
    pub purpose: [u8; 64],
}

impl ExecParams {
    pub fn new(agent: &Pubkey, amount: u64) -> Self {
        Self {
            agent: *agent,
            amount,
            nonce: None,
            ea: None,
            auth: None,
            policy: None,
            vault: None,
            mint: None,
            vault_ta: None,
            destination: None,
            token_program: None,
            purpose: purpose("test payment"),
        }
    }
}
