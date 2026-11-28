# Connecting AI agents to RELAY

RELAY gives an agent a **spending allowance with rules Solana enforces**, instead of a wallet. The agent holds only its own keypair. Everything it can do is bounded on-chain by the owner's configuration.

## Three ways to connect

1. **MCP (recommended for LLM agents).** Run [`@relay-protocol/mcp`](../../packages/mcp) and add it to Claude Desktop, Claude Code or any MCP client. The agent gets 10 structured tools such as `inspect_agent_permissions`, `execute_permitted_transfer` and `create_execution_request`.
2. **TypeScript SDK.** Construct `RelayClient` with the agent's keypair (see [SDK quickstart](../sdk/README.md)).
3. **Python SDK.** [`relay-protocol`](../../packages/python) for Python agent frameworks.

## Try it on Devnet in three commands

```bash
pnpm install && pnpm --filter @relay-protocol/sdk build && pnpm --filter @relay-protocol/mcp build
RELAY_FUNDER_KEYPAIR=~/devnet.json pnpm --filter @relay-protocol/examples setup   # prints an MCP config
pnpm --filter @relay-protocol/examples agent                                       # scripted agent via MCP
```

Paste the printed config into your MCP client, then ask the model, for example, *"Check what you're allowed to spend, then pay the supplier 20 dUSDC for invoice #1042."*

## What the agent experiences

| Situation | What happens |
|---|---|
| Within limits, approved recipient | Confirmed on Solana. A record stores the amount, purpose and intent hash. |
| Above `max_per_tx`, within `approval_limit` | Preflight suggests `create_execution_request`. Tokens move only after the owner approves. |
| Unapproved recipient, over the daily limit, revoked or expired | The program rejects it on-chain with a named error. |
| Total agent spend would exceed the circuit breaker | Nothing moves and the account freezes for **all** agents until the owner acts. |
| Agent suspects manipulation | It can call `revoke_agent` (`confirm: true`) to revoke itself permanently. |

## Designing safe agent permissions

- Keep `max_per_tx` small and let `approval_limit` cover the rare large payment.
- Approve recipients explicitly. There is no "any recipient" mode.
- Set an expiry for short-lived agents, and a circuit breaker on every vault an agent can touch.
- Name a guardian: a second key that can only freeze the account and revoke agents.
- Treat the agent's preflight answers as hints. Only on-chain results count.
