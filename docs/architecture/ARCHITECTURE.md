# RELAY — Protocol Architecture & Implementation Roadmap

> Status: **Phase 1 draft, for approval.** No code has been written yet. Nothing here is deployed or audited.
> Target: Solana Devnet. License: Apache-2.0.

RELAY is a Solana program plus a set of interfaces around it. The program is the product: it holds the assets, and it alone decides whether an agent's request runs. The SDKs, CLI, MCP server, runtime and Studio all build, sign, submit or display transactions. None of them can widen an agent's authority.

---

## 0. Toolchain baseline (verified 2026-11-28)

| Item | Decision | Note |
|---|---|---|
| Anchor | **1.2.2** (pinned in `Anchor.toml` and CI) | 2.0 is in RC, so we don't build on it. Anchor stewardship moved to OtterSec, so check the canonical repo when pinning. TS client package is now `@anchor-lang/core`. |
| Solana / Agave CLI | **4.1.2**, as recommended by Anchor 1.2.2 | |
| Token program | **SPL Token (classic) only in v1** | Token-2022 extensions (transfer fees, hooks, confidential transfers) break simple balance accounting. Token-2022 mints are rejected by account constraint. Support comes later behind an extension allowlist. |
| Program tests | **LiteSVM** (Rust + TS) for unit/integration, `anchor test` against local validator, plus Devnet E2E | bankrun is deprecated. |
| Dev OS | **WSL2 (Ubuntu)** is required on Windows | Official Solana and Anchor docs require WSL for program development. This machine currently has only Node 24 and pnpm. Rust, Solana CLI, Anchor, Python and Postgres are missing, and the only WSL distro is `docker-desktop`. |
| Off-chain | Node 24, pnpm workspaces, TypeScript, Fastify, PostgreSQL, Commander, `@modelcontextprotocol/sdk` | |
| Python | `solders` + `solana-py`, with instruction encoding generated from the Anchor IDL | We avoid `anchorpy` until we've confirmed it's maintained and compatible with Anchor 1.x IDLs. |

---

## 1. System architecture

```
                         ┌──────────────────────────── trust: owner wallet ─┐
                         │  Studio (Next.js + wallet adapter)  ·  relay CLI │
                         └───────────────┬──────────────────────────────────┘
                                         │ owner-signed txs (config, deposit, withdraw, revoke)
┌──────────── agent process ───────────┐ │
│ LLM ⇄ MCP server / Agent Kit / SDK   │ │
│ holds ONLY the agent keypair         │ │
└───────────────┬──────────────────────┘ │
   agent-signed │ execute_* txs          │
                ▼                        ▼
      ┌─────────────────────── Solana ─────────────────────────┐
      │  relay-core program  (single Anchor program)          │
      │   ├─ accounts: ExecutionAccount · Vault · Agent ·       │
      │   │            ExecutionPolicy · TransactionRecord      │
      │   ├─ policy engine  (crate: relay-policies)             │
      │   ├─ vault accounting (crate: relay-vaults)             │
      │   └─ adapters: builtin SPL Transfer → CPI SPL Token     │
      │                future: external adapter programs (§6)   │
      └──────────────┬──────────────────────────────────────────┘
                     │ events (emit!) + account state  
                     ▼
      ┌──────── RELAY Runtime (Fastify + Postgres) ────────┐
      │ relay/submit · confirm · reconcile · index · webhooks│  ← NOT an authority
      └─────────────────────────────────────────────────────┘
```

**Decision: one on-chain program, with modular Rust crates.** The brief lists Vaults, Policies and Adapters as separate modules. Shipping them as separate *programs* would add CPI hops, cross-program PDA signing and more attack surface without a security benefit. Instead:

- `programs/relay-core`: the only deployed program. It contains instruction handlers and account definitions.
- `modules/relay-policies`: a pure Rust crate (no Solana runtime dependency). It provides `evaluate(policy, auth, request, now) -> Result<Decision, PolicyError>`, the deterministic policy logic. It's exhaustively unit- and property-tested off-chain, and the program calls it.
- `modules/relay-vaults`: a pure Rust crate for checked accounting math, including the share math reserved for v2.
- `modules/relay-adapters`: the adapter interface crate (manifest types, operation codes, account-layout helpers) that third-party adapter authors depend on.

This gives modular code and testing without spreading security-critical state across programs.

---

## 2. Account model

All accounts carry `version: u8` and `bump: u8`, plus `reserved` bytes so future fields can be added without a migration. Integers are token **base units** (`u64`). Lifetime cumulative counters are `u128` so they can't overflow.

### 2.1 `ExecutionAccount`
The root primitive. Its PDA is the **token authority** for every vault token account it owns.

| Field | Type | Purpose |
|---|---|---|
| creator | Pubkey | PDA seed, immutable (survives owner rotation) |
| account_id | u64 | PDA seed, lets one creator have many accounts |
| owner | Pubkey | current ultimate authority |
| pending_owner | Option<Pubkey> | two-step ownership transfer |
| guardian | Option<Pubkey> | emergency-only key (§4) |
| status | enum {Active, Suspended} | Suspended blocks **all agent execution** |
| agent_count | u16 | informational |
| created_at / updated_at | i64 | |
| reserved | [u8; 64] | |

≈ 230 bytes.

### 2.2 `VaultAccount` (one per ExecutionAccount × mint)
Registers a mint as supported and holds accounting. The tokens themselves sit in the **ATA of (ExecutionAccount PDA, mint)**. We use the ATA so explorers and wallets show balances natively.

| Field | Type |
|---|---|
| execution_account, mint, token_account | Pubkey |
| decimals | u8 (copied from the mint at registration, re-checked on every transfer) |
| enabled | bool |
| total_deposited / total_withdrawn / total_executed | u128 |
| total_shares | u128 (always 0 in v1, reserved for share accounting) |

The authoritative balance is always the token account's `amount`. The counters are an audit trail and don't claim to be the balance, because anyone can send tokens directly to the ATA.

### 2.3 `AgentAuthorization` (one per ExecutionAccount × agent key)
| Field | Type | Purpose |
|---|---|---|
| execution_account, agent | Pubkey | |
| label | [u8; 32] | human name |
| status | enum {Active, Revoked} | **Revoked is terminal** in v1 |
| allowed_ops | u16 bitmask | `TRANSFER = 1<<0`, with future bits for adapter ops |
| approved_programs | Vec<Pubkey>, max 8 | target programs this agent may cause RELAY to CPI into |
| approved_recipients | Vec<Pubkey>, max 16 | **wallet owners** whose token accounts may receive funds |
| expires_at | Option<i64> | |
| next_nonce | u64 | replay protection (§5) |
| last_executed_at | i64 | |

≈ 1 KB, about 0.008 SOL rent. The allowlists are bounded vectors so that one account fetch shows the agent's full authority, which makes it easy to audit. If 16 recipients proves too few, v2 moves to per-entry PDAs.

### 2.4 `ExecutionPolicy` (one per AgentAuthorization × mint)
Spending limits are tied to a mint, so they always use one unit and one decimals value.

| Field | Type |
|---|---|
| agent_authorization, mint | Pubkey |
| decimals | u8 |
| max_per_tx | u64 |
| daily_limit | u64 (invariant: `max_per_tx ≤ daily_limit`) |
| window_start | i64 |
| spent_in_window | u64 |
| lifetime_spent | u128 |
| tx_count | u64 |

No policy account means the agent can't spend that mint. **Deny by default.**

### 2.5 `TransactionRecord` (one per successful agent execution)
| Field | Type |
|---|---|
| execution_account, agent_authorization, agent | Pubkey |
| nonce | u64 |
| request_id | [u8; 16] (UUID from the client or runtime, for idempotency correlation) |
| adapter / target_program | Pubkey |
| operation | u8 |
| mint, destination_token_account, recipient_owner | Pubkey |
| amount | u64 |
| slot, timestamp | u64 / i64 |
| rent_payer | Pubkey |

≈ 350 bytes, about 0.0033 SOL rent, paid by the transaction fee payer. The owner can close old records, and the rent goes back to `rent_payer`. Closing a record **does not** reopen replay, because replay protection comes from the monotonic nonce and not from whether the record exists.

**Important Solana constraint:** a rejected instruction rolls back the whole transaction, so **no on-chain account can record a rejection.** Rejections show up as failed transactions (custom error code in the logs, visible in Explorer when submitted with `skipPreflight`). The runtime indexes them from transaction metadata. This is also how the demo proves on-chain enforcement (§12).

History isn't stored in an unbounded account. It lives in per-execution record PDAs plus `emit!` log events, and the runtime indexes both. Logs can be truncated by RPC nodes, so the record PDAs are the durable source; `emit_cpi!` is a v2 option.

---

## 3. PDA derivation

| Account | Seeds | Notes |
|---|---|---|
| ExecutionAccount | `["execution_account", creator, account_id.to_le_bytes()]` | Signer seeds for all vault CPIs |
| VaultAccount | `["vault", execution_account, mint]` | |
| Vault token account | ATA(owner = ExecutionAccount PDA, mint, Tokenkeg) | `allowOwnerOffCurve` |
| AgentAuthorization | `["agent", execution_account, agent]` | |
| ExecutionPolicy | `["policy", agent_authorization, mint]` | |
| TransactionRecord | `["record", agent_authorization, next_nonce.to_le_bytes()]` | Seeded by the agent's current `next_nonce`, so each address is used once and a replayed nonce fails with `InvalidNonce`, not an init collision |

Bumps are stored in each account and reused (`bump = account.bump`), never recomputed with `find_program_address` on-chain. The SDKs export every derivation function, so on-chain and off-chain derivations can't drift apart. Each one has a golden test vector.

---

## 4. Authority model

| Actor | Can | Cannot |
|---|---|---|
| **Owner** | everything on their account: register assets, deposit, **withdraw (even while Suspended)**, authorize/update/revoke agents, set policies and allowlists, suspend/reactivate, set guardian, rotate ownership, close records | act on other owners' accounts |
| **Guardian** (optional) | `suspend_execution_account`, `revoke_agent`. These are defensive actions only. | reactivate, withdraw, authorize, change policy |
| **Agent** | `execute_transfer` within its policy; `renounce_agent` (revoke itself) | anything that widens its authority or touches config |
| **Depositor** (anyone) | `deposit` into an enabled vault | withdraw |
| **Runtime / relayer** | pay fees, submit agent-signed transactions, index | sign as owner or agent. It holds no RELAY authority. |
| **Program upgrade authority** | upgrade the program | — this is the biggest trust assumption, see §8 |

"Emergency recovery" in v1 means two things: the guardian can freeze the account immediately, and the owner can rotate to a new key (`propose_owner` → `accept_owner`). **Recovering a lost owner key** (social recovery or timelock) is out of scope for v1, and we say so rather than half-build it.

---

## 5. Instructions

**Owner / admin**
| Instruction | Signer | Effect |
|---|---|---|
| `initialize_execution_account(account_id, guardian?)` | creator | create PDA, owner = creator |
| `update_execution_account(guardian?)` | owner | |
| `propose_owner(new)` / `accept_owner` | owner / new owner | two-step rotation |
| `register_asset` | owner | create VaultAccount + ATA. Rejects non-Tokenkeg mints. |
| `deposit(amount)` | any | `transfer_checked` from the depositor to the vault, counters updated |
| `withdraw(amount)` | owner | `transfer_checked` from the vault to any token account of that mint, PDA signer. Allowed while Suspended. |
| `authorize_agent(agent, label, allowed_ops, expires_at?)` | owner | create AgentAuthorization. Rejects agent == owner, PDA or default key. |
| `update_agent(allowed_ops?, expires_at?)` | owner | |
| `revoke_agent` | owner or guardian | status = Revoked (terminal) |
| `renounce_agent` | agent | status = Revoked |
| `configure_policy(mint, max_per_tx, daily_limit)` | owner | create ExecutionPolicy. Vault must exist and decimals must match. |
| `update_spending_limit(max_per_tx, daily_limit)` | owner | enforces `max_per_tx ≤ daily_limit`. Doesn't reset spent. |
| `add/remove_approved_recipient(wallet)` | owner | bounded, de-duplicated |
| `add/remove_approved_program(program_id)` | owner | must be a known adapter target (v1: Tokenkeg only) |
| `suspend_execution_account` | owner or guardian | |
| `reactivate_execution_account` | owner | |
| `close_transaction_record` | owner | rent goes back to `rent_payer` |

`init_if_needed` is used in exactly one place: the vault ATA in `register_asset`, because anyone can pre-create an ATA and plain `init` would let them block registration. Anchor still checks the mint, authority and token program of a pre-existing ATA. Every other account has separate create and update instructions.

**Agent: `execute_transfer(amount, nonce, request_id)`** (the built-in SPL Token Transfer adapter)

The checks run in this order, and any failure aborts the whole transaction:
1. `agent` signs and matches `agent_authorization.agent` (seeds + `has_one`).
2. `agent_authorization` derives from this `execution_account`, and `execution_policy` derives from `(agent_authorization, mint)`.
3. `execution_account.status == Active` → otherwise `AccountSuspended`.
4. `agent_authorization.status == Active` → `AgentRevoked`. `now < expires_at` → `AgentExpired`.
5. `allowed_ops & TRANSFER` → `OperationNotPermitted`.
6. SPL Token program id ∈ `approved_programs` → `ProgramNotApproved`. The token program account is `Program<Token>`, so it can't be swapped for another program.
7. `nonce == next_nonce` → `InvalidNonce`.
8. Vault: VaultAccount PDA for this mint, `enabled`, `vault_token_account == vault.token_account`, token account mint and authority match the ExecutionAccount PDA.
9. Mint: `mint == policy.mint == vault.mint`, `mint.decimals == policy.decimals`.
10. Destination: `destination.mint == mint`, `destination.owner ∈ approved_recipients` → `RecipientNotApproved`, `destination != vault_token_account`.
11. `0 < amount ≤ max_per_tx` → `ExceedsPerTransactionLimit`.
12. Roll the window if `now ≥ window_start + 86_400`. Then `spent_in_window.checked_add(amount) ≤ daily_limit` → `ExceedsDailyLimit`.
13. `vault.amount ≥ amount` → `InsufficientVaultBalance`.
14. CPI `token::transfer_checked`, signed with the ExecutionAccount seeds.
15. Update spent, lifetime and count with checked math. `next_nonce += 1`. Init the TransactionRecord. `emit!(TransferExecuted{..})`. The record's rent is paid by a separate `payer` signer, which may be the agent or a relayer.

Every check has a dedicated error code, and every error code has at least one negative test (§10).

**Replay and idempotency.** Solana already deduplicates identical signatures. The per-agent **monotonic nonce** adds protection against the case that matters: the same *intent* signed again on a retry. A retry with the same nonce lands at most once, and every later attempt fails with `InvalidNonce`. So per agent, each logical request executes **at most once on-chain**. Across external systems such as webhooks, delivery is at-least-once, and we don't claim exactly-once.

**Agent-native safety features (added after Phase 1 review):**

| Feature | Instructions | Rule |
|---|---|---|
| **Payment purpose** | `execute_transfer`, `request_transfer` take `purpose: [u8; 64]` + `intent_hash: [u8; 32]` | An empty purpose is rejected (`MissingPurpose`). Both are stored in the `TransactionRecord`, so every on-chain payment says why it happened and can commit to a hash of the agent's reasoning. |
| **Approval escalation** | `request_transfer` (agent), `approve_request` (owner), `deny_request` (owner or guardian) | `ExecutionPolicy.approval_limit` (0 = off, else > `max_per_tx`). Up to that amount the agent may create an `ExecutionRequest` PDA (`["request", agent_authorization, nonce]`, consumes the nonce, TTL 60 s–7 days). Tokens move only when the owner approves. Approval re-checks account status, agent status and expiry, request expiry, the recipient allowlist, the destination and the balance. Approved amounts count toward the agent's daily spend but not the circuit breaker. |
| **Circuit breaker** | `configure_circuit_breaker` (owner) | `VaultAccount.breaker_limit` caps total autonomous spending by **all agents** in that mint per 24 h window. An execution that would exceed it **succeeds without moving tokens**, suspends the account, consumes the nonce and writes a record with `outcome = BLOCKED_BY_BREAKER`. A failing transaction can't persist the freeze, so this path returns success; clients must read the record or the `CircuitBreakerTripped` event. To recover, the owner resets the breaker, then reactivates. |

**Daily window caveat (documented):** the window is fixed and resets 24 hours after the first spend in a window. Across a reset, an agent can spend up to 2× `daily_limit` in a short span. A rolling window would need unbounded history, so this tradeoff is deliberate, and owners should size limits with it in mind. Clock source is `Clock::unix_timestamp`, which can drift by a few seconds.

**Throughput note:** each agent's policy and authorization are write-locked per execution, so one agent's executions run one after another. Different agents on the same account can run in parallel, because the ExecutionAccount is read-only in `execute_transfer`.

---

## 6. Adapter specification

**The rule: Core never forwards arbitrary instructions, and never hands its PDA signature to code it doesn't control.**

### v1: built-in adapter `spl-token-transfer@1.0.0`
- The target program is fixed: Tokenkeg (`Program<Token>`). The instruction is fixed: `transfer_checked`. The accounts are fully constrained (§5).
- The owner still has to list Tokenkeg in `approved_programs`, so "approved programs" is enforced from day one.

### v2: external adapter programs (designed now, built after v1 is proven)
An external adapter (Jupiter, Orca, Kamino…) is a separate program that implements a fixed interface. Core calls it with a **bounded-funds handoff**:

1. Core runs the same policy checks as in §5, including `approved_programs ∋ adapter_program` and an `ADAPTER_*` op bit.
2. Core moves exactly `amount` (already policy-limited) from the vault into a per-execution **escrow token account**. The escrow is a Core PDA, and Core signs that move itself.
3. Core CPIs the adapter's `relay_execute(params)` with the escrow, the output vault ATA, and adapter-declared accounts. **The ExecutionAccount PDA is never passed as a signer.**
4. Afterwards Core checks invariants: the escrow is empty, the output vault balance went up by at least `min_out`, and no other vault balance went down. If any check fails, the whole transaction reverts.

The most a malicious adapter can lose is the `amount` that already passed policy. It can't drain the vault.

**The adapter manifest** is required for every adapter. It's a JSON file plus a TS/Rust type in `modules/relay-adapters`:
```
name, version (semver), relay_core_compat (semver range), program_id,
operations[{ code, name, op_bit, params_schema, required_accounts[{name, writable, signer, derivation}] }],
supported_mints | "any", permissions_required (op bits), error_codes, audit_status, docs_url
```
Discovery happens off-chain through a manifest registry (a repo folder and npm packages). The trust decision stays on-chain: each owner approves each adapter for each agent. No protocol-wide admin can whitelist adapters into every account.

On-chain adapters and off-chain connectors are kept separate. Connectors (price feeds, quote APIs) live in `packages/agent-kit` and can only *propose* parameters. The policy checks still decide.

---

## 7. Off-chain components

**SDK (`@relay-protocol/sdk`)**
- `RelayClient` with PDA helpers, typed account fetchers and instruction builders for each instruction.
- `simulate()`, plus `preflightCheck()`, which mirrors the policy logic and explains *why* a request would fail. It's advisory only.
- `waitForConfirmation()` uses `confirmed` and `finalized` commitment and decodes custom errors into `RelayError` codes.
- Built on `@anchor-lang/core` plus `@solana/web3.js`. We pick web3.js v1 versus `@solana/kit` at scaffold time based on what Anchor 1.1's client supports.

**Python SDK (`relay-protocol`):** fetchers, PDA helpers and the agent-side instructions (`execute_transfer`, `renounce_agent`) first, then owner-side instructions.

**Runtime (Fastify + Postgres)**
- `POST /v1/executions` takes an **agent-signed** transaction plus `Idempotency-Key`. It does a unique-key insert, simulates, submits, tracks the signature, and polls until confirmed, finalized or expired (blockhash height exceeded and signature not found). Re-signing after expiry is safe because of the nonce.
- An indexer for program logs and events and for failed transactions. Webhooks are HMAC-signed, retried with backoff, and delivered at least once.
- Read APIs serve Studio's history views. **Studio reads security-relevant state such as limits and status directly from chain, not from the runtime.**

**Agent Kit / MCP server:** a local stdio MCP server configured with an agent keypair *path*. It never takes owner keys. It exposes the tools from the brief. `revoke_agent` maps to `renounce_agent`, the agent revoking itself, because owner revocation belongs to the owner's wallet. Each tool's output distinguishes *submitted*, *confirmed* and *rejected (on-chain error X)*.

**CLI (`relay`):** Commander. Every command calls the SDK against a real cluster. `relay dev` starts `solana-test-validator` (or Surfpool) with the program loaded.

**Studio:** Next.js, Tailwind, wallet adapter. Every panel shows its data source (Devnet chain, runtime index, or a **"Simulated preview"** badge). It shows no made-up metrics.

---

## 8. Trust boundaries & security assumptions

1. **Owner**: fully trusted for their own account. Owner key compromise means the account is compromised, and the guardian can't stop withdrawal by a compromised owner.
2. **Agent**: untrusted. We assume the LLM can be prompt-injected. The damage is limited to `min(daily_limit, vault balance)` per window, sent only to approved recipients through approved programs.
3. **RELAY Core**: trusted code. **The program upgrade authority is the largest centralization risk.** On Devnet it's a deployer key. Before mainnet it moves to a multisig, and the build must be verifiable. Freezing upgrades comes later.
4. **Runtime**: not trusted for authorization. If it's compromised it can withhold, delay or reorder submissions, and it can show wrong history. It can't move funds.
5. **External adapters** (v2): trusted only per owner approval, and limited by the bounded-funds handoff.
6. **External protocols**: their risks (oracle, liquidity, upgradability) pass through to whoever approved them.

Explicit non-goals and limitations: no audit has been done. Token-2022 isn't supported. The 2× burst across window resets. Validator clock drift. A submitted transaction isn't a settled one, so settlement means `confirmed`/`finalized` plus a decoded result.

---

## 9. Repository structure

As in the brief, with these clarifications:
```
relay/
  programs/relay-core/        # the only deployed program
  modules/relay-policies/     # pure Rust policy engine crate
  modules/relay-vaults/       # pure Rust accounting crate
  modules/relay-adapters/     # adapter interface crate + manifest schema
  packages/sdk | python | agent-kit | mcp
  cli/  runtime/  apps/studio/
  examples/basic-transfer | restricted-agent | autonomous-treasury
  tests/                      # LiteSVM + devnet E2E
  docs/ architecture | protocol | sdk | adapters | agents | security
  Anchor.toml  Cargo.toml (workspace)  pnpm-workspace.yaml
  LICENSE (Apache-2.0)  NOTICE  README  CONTRIBUTING  SECURITY  CODE_OF_CONDUCT  CHANGELOG
```

---

## 10. Test strategy

- **relay-policies**: unit tests plus property tests (proptest) covering "never approves above limit", window rollover at exact boundaries, and overflow at `u64::MAX`.
- **Program (LiteSVM)**: one positive test per instruction, and a **negative-test matrix** with at least one test per error code. That includes: wrong signer; agent from another account; a substituted policy, vault or mint; a destination with the wrong mint; an unapproved recipient; the vault as destination; a Token-2022 mint; a fake token program; expired, revoked or renounced agents; a suspended account; amounts of 0, `max_per_tx`+1 and daily limit+1; nonce reuse and skipped nonces; guardian trying to withdraw or reactivate; double init; and a non-owner closing a record.
- **SDK/CLI**: integration tests against a local validator.
- **Devnet E2E**: the demo script, run in CI on demand, which records the signatures.

---

## 11. Roadmap

Each phase ends with: compile, run tests, fix, and document results in `CHANGELOG.md`.

| Phase | Scope | Exit criteria |
|---|---|---|
| **0. Env** | GitHub Actions CI (Rust 1.89, Agave 4.1.2, Anchor 1.2.2 prebuilt). Local builds optional (WSL2). Repo init with license and governance docs. | CI green |
| **1. Architecture** | This document | **Your approval** |
| **2. Core** | relay-policies crate, then the program instructions in §5, then the LiteSVM positive/negative matrix | All tests pass. Deployed to Devnet with the program ID recorded. |
| **3. SDK** | TS SDK, then the Python SDK (agent side first), then `examples/basic-transfer` | Example runs on Devnet |
| **4. Adapters** | Built-in SPL adapter manifest, adapter spec doc, interface crate. External-adapter CPI flow behind a feature flag, only after Phase 2 is proven. | Spec published |
| **5. Agent Kit** | MCP server, `examples/restricted-agent` (the 8-step demo agent) | Agent demo passes on Devnet |
| **6. CLI + Runtime** | Commands in the brief, runtime + Postgres + webhooks | CLI integration tests pass |
| **7. Studio** | Dashboard on real Devnet data | Every panel uses a labeled data source |
| **8. Release** | Docs, security doc, GitHub public, tagged v0.1.0-devnet | Release checklist |

## 12. Hackathon demo mapping (Devnet, no simulation)

Devnet USDC: the demo uses a **RELAY-created test mint with 6 decimals, labelled "dUSDC"**. The faucet for Circle's Devnet USDC is rate-limited, but the SDK accepts any classic SPL mint, so Circle's Devnet USDC is optional.
- Steps 1–7 use Studio for the owner wallet: register the asset, deposit 1,000, authorize the agent with `max_per_tx` = 50 and `daily_limit` = 100, set the approved recipient and Tokenkeg.
- Steps 8–10: the agent's 20-unit transfer confirms, with a signature and an Explorer link.
- Steps 11–12: the agent tries 100 units. The demo shows both the **preflight explanation** and the transaction **submitted with `skipPreflight`**, so the failed transaction *lands on Devnet* with `ExceedsPerTransactionLimit` in Explorer. That's on-chain proof, not dashboard enforcement.
- Steps 13–15: the owner revokes. The agent's retry lands and fails with `AgentRevoked`.
- Step 16: Studio's history shows both the confirmed and the failed signatures.

---

## 13. Decisions needing your sign-off

1. Single program with pure-Rust module crates, instead of separate Vault/Policy programs.
2. Classic SPL Token only in v1. Token-2022 is rejected.
3. Allowlists are bounded vectors (8 programs, 16 recipients) inside AgentAuthorization.
4. Revocation is terminal, so you can't re-authorize the same agent key on the same account.
5. A fixed 24h window with the documented 2× boundary burst.
6. A mandatory on-chain TransactionRecord per execution (about 0.0033 SOL rent, which the owner can reclaim).
7. Emergency recovery means guardian freeze plus owner rotation. Lost-key recovery is deferred.
8. Development happens in WSL2, which needs to be installed before Phase 2.
