# Dependencies and licenses

RELAY is Apache-2.0. Its direct dependencies and their licenses (as published by each project) are listed below. Transitive dependencies are pinned in `Cargo.lock` and `pnpm-lock.yaml`.

## On-chain program (Rust)

| Crate | Version | License | Used for |
|---|---|---|---|
| `anchor-lang` | 1.2.2 | Apache-2.0 | Program framework, account validation |
| `anchor-spl` | 1.2.2 | Apache-2.0 | SPL Token / ATA CPI helpers |
| `relay-policies`, `relay-adapters` | 0.1.0 | Apache-2.0 | RELAY's own pure crates (no dependencies) |
| `litesvm` (dev) | 0.15 | Apache-2.0 | In-process SVM for tests |
| `proptest` (dev) | 1.x | MIT OR Apache-2.0 | Property tests |
| `solana-*` crates (dev, transitive) | 3.x/4.x | Apache-2.0 | Keys, messages, transactions in tests |

## TypeScript

| Package | License | Used by |
|---|---|---|
| `@anchor-lang/core` | Apache-2.0 | SDK |
| `@solana/web3.js` (v1) | MIT | SDK, MCP, examples |
| `@solana/spl-token` | Apache-2.0 | SDK, examples |
| `@noble/hashes` | MIT | SDK (SHA-256 intent hash) |
| `buffer` | MIT | SDK (browser support) |
| `@modelcontextprotocol/sdk` | MIT | MCP server, example agent |
| `zod` | MIT | MCP tool schemas |
| `typescript`, `tsx`, `@types/node` (dev) | Apache-2.0 / MIT | Build & scripts |

The CLI, runtime, Studio and Python SDK list their own dependencies in their `package.json` / `pyproject.toml`.

## Toolchain (not redistributed)

Rust 1.89 (MIT/Apache-2.0), Agave / Solana CLI 4.1.2 (Apache-2.0), Anchor CLI 1.2.2 (Apache-2.0), Node.js, pnpm.
