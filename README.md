# RELAY

**Programmable financial infrastructure for autonomous applications on Solana.**

RELAY lets AI agents and applications spend money under rules **the Solana program itself enforces**. An owner deposits SPL tokens into an **Execution Account** and gives an agent a narrow, revocable allowance instead of a private key. If the agent asks for anything outside that allowance, the RELAY program rejects it on-chain, not a dashboard and not an off-chain server.

> **Status: v0.1, live on Solana Devnet. Not audited. Do not use with real funds.**
> Program: [`9yhzRYBeUKddHtsPbuCcSB9p76Syiz4H743t81Pw9215`](https://explorer.solana.com/address/9yhzRYBeUKddHtsPbuCcSB9p76Syiz4H743t81Pw9215?cluster=devnet) · On-chain proof: [docs/devnet-proof.md](docs/devnet-proof.md)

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

Every payment must also carry a **purpose** (e.g. "invoice #1042") and may carry a hash of the agent's reasoning. Both are stored on-chain with the record.

Beyond hard limits:

- **Approval escalation:** above its autonomous limit, an agent can *request* a transfer (up to a separate approval limit). Tokens move only when the owner approves on-chain.
- **Circuit breaker:** a cap on total spending by all agents per day. If a transfer would exceed it, the program freezes the whole account instead of paying.
- **Owner control:** the owner can withdraw at any time, even while suspended, revoke agents, and rotate ownership in two steps. An optional **guardian** key can only suspend the account or revoke agents. An agent can revoke itself.

## See it work

```text
Agent pays 20 (within limits)        ✅ executed
Agent pays 100 (over 50 limit)       ❌ ExceedsPerTransactionLimit   (landed on-chain)
Agent pays an unapproved wallet      ❌ RecipientNotApproved         (landed on-chain)
Agent requests 80 → owner approves   ✅ approved_by_owner
Breaker at 60: pays 50, then 20      ✅ executed, then 🧯 blocked_by_breaker (account frozen)
Revoked agent pays 1                 ❌ AgentRevoked                 (landed on-chain)
```

Every line is a real Devnet transaction with an Explorer link in [docs/devnet-proof.md](docs/devnet-proof.md).

## Components

| Path | Component | |
|---|---|---|
| [`programs/relay-core`](programs/relay-core) | Anchor program: the protocol | 54 LiteSVM tests |
| [`modules/relay-policies`](modules/relay-policies) | Pure-Rust policy engine used on-chain | unit + property tests |
| [`modules/relay-adapters`](modules/relay-adapters) | Adapter interface + registry | [Adapter standard](docs/adapters/ADAPTER_SPEC.md) |
| [`packages/sdk`](packages/sdk) | `@relay-protocol/sdk`, TypeScript SDK | [Quickstart](docs/sdk/README.md) |
| [`packages/mcp`](packages/mcp) | `@relay-protocol/mcp`, MCP server for AI agents | [Agent guide](docs/agents/README.md) |
| [`packages/python`](packages/python) | `relay-protocol`, Python SDK | |
| [`cli`](cli) | `relay` command-line interface | |
| [`runtime`](runtime) | Off-chain submit / index / webhooks service (never an authority) | |
| [`apps/studio`](apps/studio) | RELAY Studio dashboard | |
| [`examples`](examples) | Devnet smoke test, demo setup, MCP-driven agent | |

## Quickstart

```bash
pnpm install
pnpm --filter @relay-protocol/sdk build && pnpm --filter @relay-protocol/mcp build

# Devnet demo (needs a funded Devnet keypair; never commit it)
export RELAY_FUNDER_KEYPAIR=~/devnet-keypair.json
pnpm --filter @relay-protocol/examples smoke   # full story, writes docs/devnet-proof.md
pnpm --filter @relay-protocol/examples setup   # persistent demo account + MCP config
pnpm --filter @relay-protocol/examples agent   # agent that uses RELAY only via MCP
```

### Build & test the program

CI runs on every push ([ci.yml](.github/workflows/ci.yml)). Locally you need Linux, macOS or WSL2 with Rust 1.89, Agave 4.1.2 and Anchor 1.2.2:

```bash
cargo test -p relay-policies -p relay-adapters
anchor build
cargo test -p relay-core
```

Devnet deploys run from a manual workflow ([deploy-devnet.yml](.github/workflows/deploy-devnet.yml)) using repository secrets.

## Documentation

- [Architecture, account model, PDAs, trust model](docs/architecture/ARCHITECTURE.md)
- [Adapter standard](docs/adapters/ADAPTER_SPEC.md) · [manifest schema](docs/adapters/manifest.schema.json)
- [SDK quickstart](docs/sdk/README.md) · [Connecting AI agents](docs/agents/README.md)
- [Security policy](SECURITY.md) · [Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md) · [Dependencies & licenses](docs/DEPENDENCIES.md)

## Security

See [SECURITY.md](SECURITY.md). Please report vulnerabilities privately. RELAY has **not** been audited, and the Devnet upgrade authority is a single key.

## License

[Apache-2.0](LICENSE)
