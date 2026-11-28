# RELAY Adapter Standard (v1.0)

Adapters connect RELAY Core to external Solana protocols. This document is the contract for anyone writing one. Rust types live in [`modules/relay-adapters`](../../modules/relay-adapters/src/lib.rs). The manifest schema is [`manifest.schema.json`](manifest.schema.json).

> **Status.** v0.1 of RELAY ships **one built-in adapter**, `spl-token-transfer@1.0.0`. The external-adapter call path described under "Execution interface" is the specified v2 design. It is **not implemented in RELAY Core yet**, and no third-party adapter can run today.

## 1. Principles

1. **No arbitrary instruction forwarding.** An adapter declares a closed set of operations, each with a fixed account layout. RELAY Core never relays instructions or account lists supplied by the caller.
2. **Bounded-funds handoff.** RELAY Core never passes the Execution Account PDA as a signer to code it doesn't control. It moves at most the policy-approved amount into an escrow it owns, calls the adapter, then checks post-conditions. The most a faulty or malicious adapter can lose is that approved amount.
3. **Owner-scoped trust.** No protocol-wide admin can force an adapter onto everyone. Each owner approves each adapter's program id for each agent (`approved_programs`) and grants operation bits (`allowed_ops`).
4. **Policy first.** Every operation passes the same on-chain checks as a transfer before the adapter is involved: account active, agent active and unexpired, operation bit, approved program, nonce, per-transaction and daily limits, and circuit breaker.
5. **Discovery is off-chain; trust is on-chain.** Manifests are published in this repository (and as npm/PyPI metadata). Being listed means "reviewed and documented", not "trusted for your account".

## 2. Adapter manifest

Every adapter ships a `manifest.json` that validates against [`manifest.schema.json`](manifest.schema.json):

| Field | Meaning |
|---|---|
| `name` | kebab-case identifier, unique in the registry |
| `version` | adapter semver |
| `relay_interface` | semver range of the adapter interface it implements (e.g. `^1.0.0`) |
| `program_id` | the adapter program, or for built-ins, the target program |
| `status` | `built-in` \| `listed` \| `planned` |
| `operations[]` | `{ code, op_bit, description, params, accounts[] }` |
| `operations[].accounts[]` | `{ name, writable, signer, rule }`. `rule` is one of `execution_account`, `vault_token_account`, `approved_recipient_token_account`, `program:<id>`, `adapter_pda:<seeds>` |
| `assets` | `"any"` or a list of supported mints |
| `permissions` | the `allowed_ops` bits an agent needs |
| `errors[]` | `{ code, name, message }` for adapter-specific errors |
| `audit` | `{ status: "none" \| "in-progress" \| "audited", reports[] }` |
| `docs`, `repository`, `license` | links and SPDX id |

The built-in adapter's manifest is [`adapters/spl-token-transfer/manifest.json`](../../adapters/spl-token-transfer/manifest.json).

## 3. Versioning and compatibility

- The adapter interface follows semver. An adapter built for interface `M.n` works with a RELAY Core implementing `M.k` where `k ≥ n` (`Version::is_compatible_with`).
- Breaking interface changes bump `M`. Core will then refuse to call older adapters.
- Operation bits are permanent: `Transfer = 1<<0`, `Swap = 1<<1`, `Lend = 1<<2`, `Redeem = 1<<3`. New operations take new bits and are never reused.

## 4. Execution interface (v2 design)

RELAY Core will gain one generic instruction:

```
execute_adapter(op_code, amount_in, min_amount_out, nonce, request_id, purpose, intent_hash, params: Vec<u8> ≤ 256 bytes)
```

Flow inside Core:

1. Run every policy check (§1.4) for `amount_in` of the input mint. Check that `adapter_program ∈ approved_programs` and that `allowed_ops` has the operation's bit.
2. Move exactly `amount_in` from the vault into an **escrow token account** (a Core PDA, `["escrow", execution_account, nonce]`). Core signs this itself.
3. CPI the adapter's `relay_execute(op_code, amount_in, min_amount_out, params)` with the escrow (with a Core-PDA delegate limited to `amount_in`), the **output vault ATA** and the adapter's declared accounts, in the manifest's order. **The Execution Account is never a signer in this CPI.**
4. Verify post-conditions, or revert the whole transaction:
   - the escrow is empty (all input consumed or returned to the vault);
   - the output vault balance rose by at least `min_amount_out`;
   - no other vault of the account decreased.
5. Write a `TransactionRecord` (with `target_program = adapter`) and emit an event.

An adapter program **must**:

- expose exactly the `relay_execute` entrypoint for RELAY calls, with an 8-byte discriminator `sha256("global:relay_execute")[..8]`;
- read the operation's accounts strictly in the manifest's order and validate them (owners, mints, PDAs);
- return all unused input to the escrow and send all output to the provided output vault ATA;
- not close, reassign or re-delegate any account it receives;
- return a documented error (≥ 9000) instead of partially executing.

## 5. Error handling

- RELAY Core errors are 6000–6999 (see `programs/relay-core/src/errors.rs`). Anchor constraint errors are 2000–3999.
- Adapter errors must be ≥ 9000 and listed in the manifest so SDKs can decode them (`decodeRelayError` falls back to `Custom(n)`).
- Any adapter error reverts the whole transaction. Nothing is half-executed.

## 6. Security checklist for adapter authors

- [ ] No instruction or account is taken from user input without validation against the manifest.
- [ ] The CPI target program ids are hard-coded constants.
- [ ] Slippage (`min_amount_out`) is enforced by Core's post-condition check and also by the adapter where the protocol supports it.
- [ ] Every error path has a test, including a hostile-account substitution test for every declared account.
- [ ] Compute budget is documented; total CU including Core stays under 1.4M.
- [ ] An audit or review status is recorded honestly in the manifest.

## 7. Registry and discovery

- Listed adapters live in `adapters/<name>/manifest.json` in this repository and are exposed by `relay adapter list`, the SDK and RELAY Studio.
- Off-chain *connectors* (price feeds, quote APIs, routing services) are not adapters. They live in agent tooling and can only **propose** parameters. On-chain checks still decide.
