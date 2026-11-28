# Changelog

All notable changes to RELAY. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow [SemVer](https://semver.org/).

## [Unreleased]: v0.1.0-devnet

### Program (`relay-core`, Devnet `9yhzRYBeUKddHtsPbuCcSB9p76Syiz4H743t81Pw9215`)
- Execution Accounts: PDA vaults owned by a creator-seeded account, with two-step owner rotation, an optional guardian, and suspend/reactivate.
- Vaults: classic SPL Token only (Token-2022 rejected), deposit by anyone, owner withdraw at any time (including while suspended), audit counters.
- Agents: per-agent authorization with an operations bitmask, approved programs (≤ 8), approved recipients (≤ 16), expiry, terminal revocation (owner/guardian) and self-renounce.
- Policies: per-agent, per-mint `max_per_tx`, `daily_limit` (fixed 24 h window), shared with the pure `relay-policies` crate.
- `execute_transfer` (built-in `spl-token-transfer@1.0.0` adapter): 15 ordered on-chain checks, `transfer_checked` CPI signed by the PDA, monotonic nonce replay protection, a `TransactionRecord` per execution.
- **Payment purpose**: every agent action carries a required 64-byte purpose and an optional 32-byte intent hash, stored on-chain.
- **Approval escalation**: `request_transfer` / `approve_request` / `deny_request`, with `approval_limit` and a TTL. Approval re-checks every permission.
- **Circuit breaker**: per-mint cap on total autonomous spend across all agents. Exceeding it freezes the account instead of paying.
- Size-optimized build (394 KB).

### Off-chain
- `@relay-protocol/sdk`: TypeScript SDK (browser-safe) with every instruction, typed readers, advisory preflight, and error decoding for simulated and landed failures.
- `@relay-protocol/mcp`: MCP server with 10 restricted agent tools.
- `relay-adapters` crate, adapter standard, manifest schema, built-in adapter manifest.
- Examples: Devnet smoke test ([proof](docs/devnet-proof.md)), persistent demo setup, MCP-driven example agent.
- `relay` CLI (`cli/`): account, agent, policy, request, execute, simulate, transaction, adapter, dev, test and deploy commands.
- Python SDK (`packages/python`, `relay-protocol`): IDL-driven codec, all instructions, async client, parity fixtures with the TS SDK.
- RELAY Runtime (`runtime/`): idempotent submission, an indexer that also stores on-chain rejections, an activity API, HMAC-signed webhooks, and Memory and Postgres stores.
- RELAY Studio (`apps/studio`): static Next.js dashboard (accounts, agents, requests, transactions, adapters, developer, settings) with a read-only Inspect mode. Deployed to GitHub Pages by `studio-pages.yml`.

### Testing
- 54 LiteSVM integration tests (including the rejection-case matrix), 12 policy-engine tests with property tests, adapter crate tests, SDK and MCP unit tests. All run in CI.

### Known limitations
- Not audited. Devnet only. The upgrade authority is a single key.
- Fixed daily windows allow up to 2× `daily_limit` around a reset.
- External adapters (Jupiter, Kamino) are specified, not implemented.
