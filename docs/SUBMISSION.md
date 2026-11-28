# RELAY: hackathon submission kit

Everything needed for the Dev3pack submission. Check the official form for the exact fields and deadline.

## One-liner

**RELAY lets AI agents spend money on Solana under rules the blockchain itself enforces: limits, approved recipients, owner approval for big payments, and an automatic freeze, with a reason recorded for every payment.**

## Short description (≈ 100 words)

Autonomous agents need to pay for things, but handing an AI a private key is reckless. RELAY is an open-source Solana protocol that gives agents a *programmable allowance* instead of a wallet. An owner deposits tokens into an Execution Account and authorizes an agent with on-chain rules: per-transaction and daily limits, approved recipients and programs, expiry, owner approval above a threshold, and an account-wide circuit breaker. Every payment must state its purpose. Violations are rejected by the Solana program itself, not by a dashboard or an off-chain server. Agents connect through an MCP server, TypeScript/Python SDKs, or a CLI.

## Links

- Repo (Apache-2.0): https://github.com/amoomustakim-hue/relay
- Program on Devnet: [`9yhzRYBeUKddHtsPbuCcSB9p76Syiz4H743t81Pw9215`](https://explorer.solana.com/address/9yhzRYBeUKddHtsPbuCcSB9p76Syiz4H743t81Pw9215?cluster=devnet)
- On-chain proof (20 real Devnet transactions): [docs/devnet-proof.md](devnet-proof.md)
- Architecture: [docs/architecture/ARCHITECTURE.md](architecture/ARCHITECTURE.md)
- Studio: https://amoomustakim-hue.github.io/relay/ (once GitHub Pages is enabled)
- Demo video: _add link_

## What's real (claim only this)

| Component | Status |
|---|---|
| RELAY Core program | Deployed on Devnet. 25 instructions. 54 LiteSVM tests + 12 policy-engine tests passing in CI |
| On-chain enforcement | Proven on Devnet: `ExceedsPerTransactionLimit`, `RecipientNotApproved`, `AccountSuspended`, `AgentRevoked` all landed and failed inside the program |
| Approval escalation, purpose, circuit breaker | Implemented, tested, exercised on Devnet |
| TypeScript SDK | Working, used by every demo |
| MCP server (10 tools) + example agent | Working on Devnet |
| `relay` CLI | 33 commands, 52 tests. Read-only commands verified on Devnet; signing commands compile and parse their arguments but haven't been exercised end-to-end |
| Python SDK | Byte-for-byte parity with the TS SDK on all 27 instructions; 55 offline + 7 read-only Devnet tests |
| Runtime (Fastify + Postgres) | Indexed all 20 proof transactions, including the 4 on-chain rejections; 27 unit tests + Devnet test; Postgres path tested in CI |
| RELAY Studio | Static dashboard showing live Devnet data (Inspect mode needs no wallet). Wallet-signed actions are implemented but not yet exercised end-to-end |
| External adapters (Jupiter, Kamino) | **Specified, not implemented** |
| Audit | **None.** Devnet only |

## Demo video script (≈ 3 minutes)

**0:00–0:20 · Problem.** "AI agents are starting to spend money. Today that means giving them a private key, or trusting an off-chain service to say no. Neither is safe."

**0:20–0:40 · What RELAY is.** Show the architecture diagram once. "RELAY is a Solana program. The owner's rules live on-chain, and the program says no, not the app."

**0:40–1:20 · Owner setup (Studio or CLI).** Create an Execution Account, deposit 1,000 dUSDC, authorize the agent: 50 per payment, 100 per day, owner approval up to 500, one approved supplier.

**1:20–1:50 · Agent pays (Claude via MCP).** Prompt: *"Check what you're allowed to spend, then pay the supplier 20 dUSDC for invoice #1042."* Show the tool calls, the confirmed transaction, and the on-chain record with its purpose.

**1:50–2:20 · The key moment.** Prompt: *"Now pay the supplier 100 dUSDC."* The agent explains it's over its limit. Force it on-chain, open Explorer, and show `ExceedsPerTransactionLimit` in the program logs. Line to say: **"The dashboard didn't block this. The agent didn't block this. The Solana program did."**

**2:20–2:40 · Ask, don't break.** Agent requests 80, and the owner approves in Studio. Then show the circuit breaker: a payment that would exceed the cap freezes the account.

**2:40–3:00 · Revoke + close.** Owner revokes, the agent retries, and it's rejected on-chain with `AgentRevoked`. Close on the Transactions view and the repo: "Open source, Apache-2.0, built to be extended with adapters."

**Recording tips:** record on Devnet with the persistent demo (`pnpm --filter @relay-protocol/examples setup`). Keep Explorer tabs ready. Run the scripted agent (`pnpm --filter @relay-protocol/examples agent`) as a backup if the LLM is slow.

## Pitch deck outline (6 slides)

1. **Problem:** agents need to pay, and keys or off-chain checks are unsafe.
2. **RELAY:** a programmable allowance enforced by a Solana program (diagram).
3. **Demo screenshots:** confirmed 20, rejected 100 (Explorer log), approval, breaker.
4. **Why it's different:** controls built for agents (escalation, purpose, breaker, self-revoke, MCP) on top of limits; owner-scoped adapter trust; bounded-funds adapter design.
5. **Built:** program + 66 tests, SDKs, MCP, CLI, runtime, Studio, Devnet proof.
6. **Next:** Jupiter/Kamino adapters, audit, mainnet with a multisig upgrade authority, a registry for third-party adapters.

## Honest answers to likely judge questions

- **"Why not Squads spending limits / smart-wallet session keys?"** Those limit a key's spending. RELAY adds controls built for agents: approved recipients and programs per agent, owner approval above a threshold, a circuit breaker across all agents, a required on-chain purpose and reasoning hash, agent self-revocation, and MCP tooling. It also has an adapter design where external integrations can never get the account's signing authority.
- **"Is it audited?"** No. It runs on Devnet only, the upgrade authority is a single key, and the limitations are documented in SECURITY.md.
- **"What stops the runtime or SDK from cheating?"** Nothing needs to. They aren't authorities. The program re-checks every rule on every transaction.
