# RELAY

**Programmable financial infrastructure for autonomous applications on Solana.**

RELAY is an open-source Solana protocol. An owner deposits SPL tokens into an **Execution Account** and gives AI agents or applications narrow, **on-chain-enforced** permissions. An agent can move funds only within those permissions. Anything outside them is rejected by the program itself, not by a dashboard or an off-chain service.

> Status: **v0.1 in development, Solana Devnet only. Not audited. Do not use with real funds.**

## What the program enforces

For every agent request, `relay-core` checks on-chain:

- The Execution Account is active, not suspended.
- The agent is authorized, not revoked, and not expired.
- The operation is permitted, and the target program is approved (v1: SPL Token).
- The nonce matches, so the same request can't execute twice.
- The asset is registered and the mint and decimals match.
- The destination token account is owned by an approved recipient.
- The amount is within the per-transaction limit and the daily limit (a fixed 24-hour window).
- The vault has enough balance.

Every payment must also carry a **purpose** (e.g. "invoice #1042"), stored on-chain with the record.

Only then does it move tokens, by CPI to SPL Token signed with the Execution Account PDA. Each successful execution writes a `TransactionRecord` account and emits an event.

Beyond hard limits:

- **Approval escalation:** above its autonomous limit, an agent can *request* a transfer (up to a separate approval limit). Tokens move only when the owner approves on-chain.
- **Circuit breaker:** a cap on total spending by all agents per day. If a transfer would exceed it, the program freezes the whole account instead of paying.

The owner can withdraw at any time, even while the account is suspended. The owner can also revoke agents and rotate ownership in two steps. An optional **guardian** key can only suspend the account or revoke agents.

## Repository

```
programs/relay-core/     Anchor program (the protocol)
  tests/                 LiteSVM integration tests: success paths + rejection cases
modules/relay-policies/  Pure-Rust policy engine shared by the program (unit + property tests)
docs/architecture/       Protocol architecture, account model, PDAs, trust model, roadmap
```

The SDKs (TypeScript and Python), MCP server, CLI, runtime and Studio come in later phases. See the [roadmap](docs/architecture/ARCHITECTURE.md#11-roadmap).

## Build & test

CI runs on every push. See [.github/workflows/ci.yml](.github/workflows/ci.yml).

To run it locally, you need Linux, macOS or WSL2, plus Rust 1.89, Agave 4.1.2 and Anchor 1.2.2:

```bash
cargo test -p relay-policies     # policy engine
anchor build                     # compiles target/deploy/relay_core.so + IDL
cargo test -p relay-core         # program tests against the compiled .so
```

Program ID (Devnet, not yet deployed): `9yhzRYBeUKddHtsPbuCcSB9p76Syiz4H743t81Pw9215`

## Security

See [SECURITY.md](SECURITY.md). Please report vulnerabilities privately. RELAY has **not** been audited.

## License

[Apache-2.0](LICENSE)
