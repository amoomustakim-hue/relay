# @relay-protocol/mcp

A [Model Context Protocol](https://modelcontextprotocol.io) server that gives AI agents **restricted, structured** access to a RELAY Execution Account on Solana.

The server holds **only an agent keypair**. It has no tools to sign arbitrary transactions, export keys, change policies, withdraw, or approve its own requests. Every payment is enforced by the RELAY program on-chain. The server's preflight check is advisory and only explains decisions.

## Tools

| Tool | What it does |
|---|---|
| `list_execution_accounts` | Accounts this agent is authorized on |
| `inspect_execution_account` | Owner, status, vault balances |
| `get_account_balance` | Vault balance for a mint |
| `inspect_agent_permissions` | Status, expiry, approved recipients and programs, limits, remaining allowance, approval limit, circuit breaker |
| `execute_permitted_transfer` | Pay an approved recipient within limits (purpose required; optional reasoning is hashed on-chain) |
| `create_execution_request` | Ask the owner to approve an amount above the per-transaction limit |
| `check_request_status` | Is a request still pending? |
| `list_transactions` | On-chain transaction records |
| `inspect_transaction` | Decode a record or a transaction signature, including on-chain RELAY errors |
| `revoke_agent` | The agent revokes **itself** (requires `confirm: true`) |

## Configure

```json
{
  "mcpServers": {
    "relay": {
      "command": "npx",
      "args": ["-y", "@relay-protocol/mcp"],
      "env": {
        "RELAY_AGENT_KEYPAIR": "/path/to/agent-keypair.json",
        "RELAY_EXECUTION_ACCOUNT": "<execution account address>",
        "RELAY_MINT": "<token mint>",
        "RELAY_RPC_URL": "https://api.devnet.solana.com"
      }
    }
  }
}
```

Until the package is published to npm, use `"command": "node", "args": ["<repo>/packages/mcp/dist/index.js"]`. `pnpm --filter @relay-protocol/examples setup` prints a ready-made config for a Devnet demo account.

`RELAY_ALLOW_FORCE_ONCHAIN=true` enables a **demo-only** `force_onchain` flag. With it, `execute_permitted_transfer` sends a transfer even when the preflight predicts a rejection, so the rejection lands on-chain and shows in Explorer. Leave it off in real deployments.

## Example agent

[`examples/restricted-agent/agent.ts`](../../examples/restricted-agent/agent.ts) uses RELAY only through this server. It reads its permissions, pays 20, inspects the record, then attempts 100, which the program rejects on-chain with `ExceedsPerTransactionLimit`.
