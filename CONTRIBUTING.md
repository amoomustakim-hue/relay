# Contributing to RELAY

Thanks for helping build RELAY. This guide covers how the repository is organized, how to run everything, and what we expect from changes.

## Ground rules

- **The protocol is the product.** Security-critical rules live in the on-chain program (`programs/relay-core`). Never move enforcement into the SDK, runtime, MCP server or dashboard. Off-chain code may *explain* a decision but must never *make* it.
- **Every rejection path needs a negative test.** A new check in the program means a new error code (appended at the end of `RelayError`, never reordered) and a LiteSVM test asserting that exact code.
- **No secrets in the repo.** Keypairs, `.env` files and RPC API keys stay out of git. `.gitignore` already covers `*-keypair.json`, `id.json`, `.env*` and `examples/.demo/`.
- **No fabricated data.** UIs and docs show real chain data or clearly labelled placeholders.
- Be kind. See [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).

## Repository layout

| Path | What |
|---|---|
| `programs/relay-core` | Anchor program (Rust). The only deployed program. |
| `modules/relay-policies` | Pure Rust policy engine used by the program (no Solana deps). |
| `modules/relay-adapters` | Adapter interface types and manifest schema. |
| `packages/sdk` | `@relay-protocol/sdk`, the TypeScript SDK. |
| `packages/mcp` | `@relay-protocol/mcp`, the MCP server for AI agents. |
| `packages/python` | `relay-protocol`, the Python SDK. |
| `cli` | `@relay-protocol/cli`, the `relay` command. |
| `runtime` | Off-chain coordination service: submit, index, webhooks. |
| `apps/studio` | RELAY Studio dashboard (Next.js, static export). |
| `examples` | Devnet smoke test, demo setup, MCP-driven example agent. |
| `docs` | Architecture, adapters, agents, security, Devnet proof. |

## Prerequisites

- **Program:** Linux, macOS or WSL2 with Rust 1.89, Agave (Solana CLI) 4.1.2 and Anchor 1.2.2. See [README](README.md). CI builds with exactly these.
- **TypeScript:** Node ≥ 20 and pnpm 10.
- **Python:** Python ≥ 3.10.

## Common tasks

```bash
# Program
cargo test -p relay-policies
anchor build && node scripts/sync-idl.mjs   # rebuild + refresh the SDK's IDL
cargo test -p relay-core                    # LiteSVM tests against target/deploy/relay_core.so

# TypeScript
pnpm install
pnpm --filter @relay-protocol/sdk test
pnpm --filter @relay-protocol/mcp test

# Devnet (needs a funded Devnet keypair; never commit it)
RELAY_FUNDER_KEYPAIR=~/devnet.json pnpm --filter @relay-protocol/examples smoke
```

## Changing the program

1. Keep instructions small and composable; prefer a new instruction to a mode flag.
2. Account layout changes need a `version` bump and a migration note in `CHANGELOG.md`. Append new fields before `reserved` or consume `reserved` bytes.
3. Run `anchor build`, then `node scripts/sync-idl.mjs`, and commit the regenerated `packages/sdk/src/idl.ts` + `relay_core_types.ts`.
4. Update `docs/architecture/ARCHITECTURE.md` if behaviour or trust assumptions change.

## Writing an adapter

Read [docs/adapters/ADAPTER_SPEC.md](docs/adapters/ADAPTER_SPEC.md) first. Adapters must never require RELAY Core to forward arbitrary instructions or to pass its PDA signature to adapter code.

## Pull requests

- One logical change per PR, with tests. CI (program build + LiteSVM tests, TypeScript, Python, runtime) must be green.
- Describe the security impact, even if it's "none".
- Report vulnerabilities privately as described in [SECURITY.md](SECURITY.md), not in a PR or issue.

By contributing you agree that your contributions are licensed under the [Apache License 2.0](LICENSE).
