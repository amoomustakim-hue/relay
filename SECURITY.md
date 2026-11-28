# Security Policy

## Status

RELAY is pre-release software running on Solana **Devnet only**. It has **not been audited**. Do not use it with real funds.

## Reporting a vulnerability

Please **do not open a public issue** for security problems. Report them privately through GitHub's
[private vulnerability reporting](https://docs.github.com/en/code-security/security-advisories/guidance-on-reporting-and-writing-information-about-vulnerabilities/privately-reporting-a-security-vulnerability)
on this repository (Security tab → "Report a vulnerability").

Please include:
- the affected component (program instruction, SDK, runtime, …) and commit,
- a description of the issue and its impact,
- steps or a test case to reproduce it.

We aim to acknowledge reports within 72 hours.

## Scope and trust model

The authoritative trust model is in [docs/architecture/ARCHITECTURE.md §8](docs/architecture/ARCHITECTURE.md#8-trust-boundaries--security-assumptions). In short:

- **Security-critical rules are enforced only by the on-chain program.** The SDKs, runtime, MCP server and dashboard are never authorities.
- Agents are treated as untrusted. The most an agent can lose is limited by its policy: approved recipients and programs, per-transaction and daily limits.
- The **program upgrade authority** is the largest centralization risk. On Devnet it is a single developer key.

## Known limitations (v0.1)

- Only classic SPL Token mints are supported. Token-2022 is rejected.
- Daily limits use a fixed 24-hour window. An agent can spend up to 2× `daily_limit` in a short span around a window reset.
- Time checks use the validator clock (`Clock::unix_timestamp`), which can drift by a few seconds.
- A lost owner key cannot be recovered. The guardian can freeze the account but cannot withdraw.
