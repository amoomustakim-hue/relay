//! # relay-adapters
//!
//! The RELAY adapter interface. An adapter connects RELAY Core to one external Solana protocol
//! (SPL Token, Jupiter, Kamino, …) through a fixed, documented contract. See
//! `docs/adapters/ADAPTER_SPEC.md` for the full standard.
//!
//! Two invariants every adapter must respect:
//! 1. **No arbitrary instruction forwarding.** An adapter declares a closed set of operations,
//!    each with a fixed account layout; RELAY Core never relays caller-supplied instructions.
//! 2. **Bounded-funds handoff.** RELAY Core never passes its Execution Account PDA signature to
//!    adapter code. It moves at most the policy-approved amount into an escrow it controls, invokes
//!    the adapter, then verifies post-conditions (escrow empty, minimum output received, no other
//!    vault decreased). A malicious adapter can lose at most what policy already allowed.
//!
//! This crate is dependency-free so it can be used on-chain, off-chain and in adapter programs.

#![cfg_attr(not(test), no_std)]
#![forbid(unsafe_code)]

/// Version of the adapter interface defined by this crate.
pub const INTERFACE_VERSION: Version = Version { major: 1, minor: 0, patch: 0 };

/// Semantic version (adapter or interface).
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub struct Version {
    pub major: u16,
    pub minor: u16,
    pub patch: u16,
}

impl Version {
    /// An adapter built against `self` works with a RELAY Core implementing `core`
    /// if the major versions match and the core's minor is at least the adapter's.
    pub const fn is_compatible_with(&self, core: &Version) -> bool {
        self.major == core.major && core.minor >= self.minor
    }
}

/// Operation kinds. Each maps to one bit in `AgentAuthorization::allowed_ops`
/// (bit values MUST stay in sync with `relay_policies::ops`).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
#[repr(u16)]
pub enum Operation {
    /// Move tokens from the vault to an approved recipient.
    Transfer = 1 << 0,
    /// Exchange one vault token for another (planned; e.g. Jupiter).
    Swap = 1 << 1,
    /// Deposit vault tokens into a lending market (planned; e.g. Kamino).
    Lend = 1 << 2,
    /// Withdraw from a lending market back to the vault (planned).
    Redeem = 1 << 3,
}

impl Operation {
    pub const fn bit(self) -> u16 {
        self as u16
    }
}

/// Lifecycle of an adapter in the RELAY registry.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AdapterStatus {
    /// Compiled into RELAY Core.
    BuiltIn,
    /// External adapter program, reviewed and listed.
    Listed,
    /// Specified, not implemented.
    Planned,
}

/// How an account required by an operation is derived. Adapters must declare every account;
/// RELAY Core rejects calls whose accounts don't match these rules.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AccountRule {
    /// The Execution Account PDA (never passed as signer to external adapters).
    ExecutionAccount,
    /// The vault token account for the input mint.
    VaultTokenAccount,
    /// A token account owned by an approved recipient.
    ApprovedRecipientTokenAccount,
    /// A fixed program id.
    Program(&'static str),
    /// A PDA of the adapter program with documented seeds.
    AdapterPda(&'static str),
}

/// One account in an operation's fixed layout.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct AccountSpec {
    pub name: &'static str,
    pub writable: bool,
    pub signer: bool,
    pub rule: AccountRule,
}

/// One operation an adapter supports.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct OperationSpec {
    pub operation: Operation,
    pub accounts: &'static [AccountSpec],
}

/// Static description of an adapter (the on-chain-relevant part of its manifest).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct AdapterDescriptor {
    pub name: &'static str,
    pub version: Version,
    pub interface: Version,
    /// Base58 program id the adapter targets (or the adapter program itself).
    pub program_id: &'static str,
    pub status: AdapterStatus,
    pub operations: &'static [OperationSpec],
}

impl AdapterDescriptor {
    pub fn supports(&self, op: Operation) -> bool {
        self.operations.iter().any(|o| o.operation == op)
    }

    /// Bitmask of `allowed_ops` bits an agent needs for every operation of this adapter.
    pub fn required_ops_mask(&self) -> u16 {
        self.operations.iter().fold(0, |m, o| m | o.operation.bit())
    }
}

/// SPL Token program id.
pub const SPL_TOKEN_PROGRAM_ID: &str = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";

/// The built-in adapter shipped with RELAY Core v0.1: `execute_transfer` → `transfer_checked`.
pub const SPL_TOKEN_TRANSFER: AdapterDescriptor = AdapterDescriptor {
    name: "spl-token-transfer",
    version: Version { major: 1, minor: 0, patch: 0 },
    interface: INTERFACE_VERSION,
    program_id: SPL_TOKEN_PROGRAM_ID,
    status: AdapterStatus::BuiltIn,
    operations: &[OperationSpec {
        operation: Operation::Transfer,
        accounts: &[
            AccountSpec { name: "vault_token_account", writable: true, signer: false, rule: AccountRule::VaultTokenAccount },
            AccountSpec { name: "mint", writable: false, signer: false, rule: AccountRule::Program("mint of the vault") },
            AccountSpec { name: "destination", writable: true, signer: false, rule: AccountRule::ApprovedRecipientTokenAccount },
            AccountSpec { name: "authority", writable: false, signer: true, rule: AccountRule::ExecutionAccount },
            AccountSpec { name: "token_program", writable: false, signer: false, rule: AccountRule::Program(SPL_TOKEN_PROGRAM_ID) },
        ],
    }],
};

/// All adapters known to this version of RELAY, including planned ones.
pub const REGISTRY: &[AdapterDescriptor] = &[
    SPL_TOKEN_TRANSFER,
    AdapterDescriptor {
        name: "jupiter-swap",
        version: Version { major: 0, minor: 1, patch: 0 },
        interface: INTERFACE_VERSION,
        program_id: "JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4",
        status: AdapterStatus::Planned,
        operations: &[OperationSpec { operation: Operation::Swap, accounts: &[] }],
    },
    AdapterDescriptor {
        name: "kamino-lend",
        version: Version { major: 0, minor: 1, patch: 0 },
        interface: INTERFACE_VERSION,
        program_id: "KLend2g3cP87fffoy8q1mQqGKjrxjC8boSyAYavgmjD",
        status: AdapterStatus::Planned,
        operations: &[
            OperationSpec { operation: Operation::Lend, accounts: &[] },
            OperationSpec { operation: Operation::Redeem, accounts: &[] },
        ],
    },
];

/// Look up an adapter by name.
pub fn find(name: &str) -> Option<&'static AdapterDescriptor> {
    REGISTRY.iter().find(|a| a.name == name)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builtin_transfer_adapter_is_consistent() {
        let a = find("spl-token-transfer").unwrap();
        assert_eq!(a.status, AdapterStatus::BuiltIn);
        assert!(a.supports(Operation::Transfer));
        assert!(!a.supports(Operation::Swap));
        assert_eq!(a.required_ops_mask(), 1);
        assert!(a.version.is_compatible_with(&INTERFACE_VERSION));
        // The only signer is the Execution Account, and only for the built-in (in-core) adapter.
        let signers: Vec<_> = a.operations[0].accounts.iter().filter(|x| x.signer).collect();
        assert_eq!(signers.len(), 1);
        assert_eq!(signers[0].rule, AccountRule::ExecutionAccount);
    }

    #[test]
    fn only_builtin_adapters_are_active_in_v1() {
        for a in REGISTRY {
            if a.name != "spl-token-transfer" {
                assert_eq!(a.status, AdapterStatus::Planned, "{} must be planned in v1", a.name);
            }
        }
    }

    #[test]
    fn operation_bits_match_policy_engine() {
        assert_eq!(Operation::Transfer.bit(), 1); // relay_policies::ops::TRANSFER
    }

    #[test]
    fn version_compatibility() {
        let adapter = Version { major: 1, minor: 2, patch: 0 };
        assert!(adapter.is_compatible_with(&Version { major: 1, minor: 3, patch: 0 }));
        assert!(!adapter.is_compatible_with(&Version { major: 1, minor: 1, patch: 9 }));
        assert!(!adapter.is_compatible_with(&Version { major: 2, minor: 5, patch: 0 }));
    }
}
