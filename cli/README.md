# @relay-protocol/cli

`relay` is the command-line interface for [RELAY](../README.md): programmable Execution Accounts with on-chain agent permissions on Solana. Every command calls the RELAY Core program through [`@relay-protocol/sdk`](../packages/sdk) on a real cluster. RELAY Core is deployed on **Devnet** at `9yhzRYBeUKddHtsPbuCcSB9p76Syiz4H743t81Pw9215`.

## Install / build

```bash
pnpm install
pnpm --filter @relay-protocol/sdk build
pnpm --filter @relay-protocol/cli build
node cli/dist/index.js --help        # or: pnpm --filter @relay-protocol/cli exec relay --help
```

Requires Node.js 22.12 or newer.

## Global options

| Option | Default | |
|---|---|---|
| `--rpc <url>` | `rpc` from `relay.config.json`, else the cluster's public RPC | RPC endpoint |
| `--keypair <path>` | `keypair` from `relay.config.json`, else `~/.config/solana/id.json` | Signer for transactions |
| `--cluster <devnet\|localnet\|mainnet-beta>` | `cluster` from config, else `devnet` | Picks the default RPC and Explorer links |
| `--json` | off | Machine-readable JSON on stdout (errors are `{"ok":false,"error":{...}}`) |

Precedence: command-line flag > `./relay.config.json` > built-in default. Global options can go before or after the subcommand.

**Amounts** are decimal token units (`12.5`), converted to base units with the mint's on-chain decimals (read from the vault). Too many decimal places, negatives, and zero (where not allowed) are rejected.

**Defaults:** wherever an argument is `<ea>` or `<mint>`, passing `.` uses `executionAccount` / `mint` from `relay.config.json`. Commands whose only argument is `[ea]` (for example `account inspect`) use the default when it is omitted.

**Read-only commands** (`list`, `inspect`, `simulate --agent`, `transaction`, `adapter`) never load a private key.

## Commands

### `relay init`

Writes `relay.config.json` in the current directory. Refuses to overwrite it without `--force`.

```bash
relay --cluster devnet --keypair ~/.config/solana/owner.json init \
  --execution-account HkQ1uGitESghUvVePpWxcKwqLpEsr4WXoQpEcCXTiH7 \
  --mint 8aYUnjjsonakBfx562YCAjD7cNMPNDfMb8HhJhokJPUg
```

```json
{
  "rpc": "https://api.devnet.solana.com",
  "keypair": "~/.config/solana/owner.json",
  "cluster": "devnet",
  "executionAccount": "HkQ1uGitESghUvVePpWxcKwqLpEsr4WXoQpEcCXTiH7",
  "mint": "8aYUnjjsonakBfx562YCAjD7cNMPNDfMb8HhJhokJPUg"
}
```

### `relay account …` (owner)

| Command | What it does |
|---|---|
| `account create [--id n] [--guardian pk]` | Create an Execution Account owned by `--keypair` (PDA from owner + id) |
| `account list [--owner pk]` | List accounts owned by `--owner` (default: the keypair's public key) |
| `account inspect [ea]` | Status, owner, guardian, vaults and balances, agents summary, pending requests |
| `account deposit <ea> <mint> <amount>` | Deposit from the signer's associated token account (anyone may deposit) |
| `account withdraw <ea> <mint> <amount> [--to tokenAccount]` | Owner withdrawal (default: owner's ATA, created if needed) |
| `account register-asset <ea> <mint>` | Enable a mint (creates the vault) |
| `account suspend <ea>` | Freeze all agent execution (owner or guardian) |
| `account reactivate <ea>` | Unfreeze (owner) |
| `account breaker <ea> <mint> <limit>` | Circuit breaker: max total agent spend per 24h before auto-suspend. `0` disables |

```bash
relay account create --guardian 3Hv4WkY6Bo1oyVFVxqMV6KrRMECyFZC2sBUTSUkFu7Sb
relay account register-asset <ea> <mint>
relay account deposit <ea> <mint> 1000
relay account breaker <ea> <mint> 60
relay account inspect HkQ1uGitESghUvVePpWxcKwqLpEsr4WXoQpEcCXTiH7
```

### `relay agent …`

| Command | What it does |
|---|---|
| `agent authorize <ea> <agentPk> [--label text] [--expires iso\|unix]` | Authorize an agent key (owner) |
| `agent list [ea]` | Agents with status, expiry, allowlist sizes, policies |
| `agent inspect <ea> <agentPk>` | One agent: allowlists, nonce, per-mint policies and remaining allowance |
| `agent allow-recipient <ea> <agentPk> <wallet>` | Add a recipient wallet to the allowlist (owner) |
| `agent remove-recipient <ea> <agentPk> <wallet>` | Remove a recipient (owner) |
| `agent allow-program <ea> <agentPk> [program]` | Approve the target program (v1: SPL Token only, the default) |
| `agent remove-program <ea> <agentPk> [program]` | Remove an approved program (owner) |
| `agent revoke <ea> <agentPk>` | Revoke permanently (owner or guardian) |
| `agent renounce <ea>` | The agent revokes **itself**; `--keypair` is the agent |

`--expires` takes unix seconds (`1798761600`) or an ISO date (`2026-12-31`, `2026-12-31T23:59:59Z`). It must be in the future.

```bash
relay agent authorize <ea> <agent> --label payroll-bot --expires 2026-12-31
relay agent allow-recipient <ea> <agent> <supplierWallet>
relay agent allow-program <ea> <agent>
```

### `relay policy …`

| Command | What it does |
|---|---|
| `policy inspect <ea> <agentPk> <mint>` | Limits, spend in the 24h window, remaining allowance, window reset time |
| `policy set <ea> <agentPk> <mint> --max-per-tx n --daily n [--approval n]` | Create the policy (owner) |
| `policy update <ea> <agentPk> <mint> [--max-per-tx n] [--daily n] [--approval n]` | Change limits; omitted flags keep their on-chain values |

`--approval` is the ceiling for escalation requests (`0` = off). It must be greater than `--max-per-tx`, and `--max-per-tx` must not exceed `--daily`; the program rejects anything else with `InvalidLimits`.

```bash
relay policy set <ea> <agent> <mint> --max-per-tx 50 --daily 300 --approval 500
relay policy update <ea> <agent> <mint> --daily 400
```

### `relay execute` (agent)

```bash
relay --keypair agent.json execute <ea> <mint> <recipient> 20 --purpose "invoice #1042"
relay --keypair agent.json execute <ea> <mint> <recipient> 80 --purpose "annual license" --request --ttl 3600
relay --keypair agent.json execute <ea> <mint> <recipient> 100 --purpose "over limit" --skip-preflight
```

`--keypair` is the **agent**. `--purpose` (max 64 bytes) is required and stored on-chain. The output states the outcome:

| Outcome | Meaning | Exit |
|---|---|---|
| `EXECUTED` | Tokens moved; a TransactionRecord was written | 0 |
| `BLOCKED BY CIRCUIT BREAKER` | No tokens moved; the account is now suspended; the attempt is recorded | 3 |
| `REJECTED: <RelayError>` | The program refused it. The output says whether it **landed on-chain** (fee charged, visible in Explorer) or was **rejected in simulation** (never reached the chain) | 1 |
| `REQUEST CREATED` (`--request`) | An escalation request awaits `relay request approve` | 0 |

`--skip-preflight` skips RPC simulation so a rejected transfer still lands on-chain as proof of enforcement. Every signature is printed with its Explorer link.

### `relay simulate`

```bash
relay simulate <ea> <mint> <recipient> 100 --agent 9coWy8xgpM516zGMo3Daccp95ZJDXizQoffG8dt2LNWL
```

An advisory preflight (`preflightTransfer`) of what the program would decide, explained in plain English: allowance remaining, whether the breaker would trip, and whether the agent can escalate. The agent defaults to the `--keypair` public key; `--agent` lets you simulate without any key. **The on-chain program is the authority.** Exit 0 means it would be accepted, 2 means it would be rejected.

### `relay request …`

| Command | What it does |
|---|---|
| `request list [ea]` | Pending escalation requests (expired ones are flagged) |
| `request approve <requestPk>` | Owner approves: tokens move now (outcome `approved_by_owner`) |
| `request deny <requestPk>` | Owner or guardian denies or cleans up an expired request |

### `relay transaction …` (alias `tx`)

| Command | What it does |
|---|---|
| `transaction list [ea] [--limit n]` | On-chain TransactionRecords, newest first (executed / blocked_by_breaker / approved_by_owner) |
| `transaction inspect <recordPk\|signature> [--logs]` | A record's decoded fields, or a transaction's status with its decoded RELAY error if it failed |

```bash
relay tx inspect 3kpwYeYFwdtCVzL3Uwgy2bPvwq4d8gqMqHrTfnmQzTNo2Gx4K5pekohHMkQjh7CqqUo5tybBed9aigjtevpagdji
#   Status: FAILED on-chain: ExceedsPerTransactionLimit (6012): Amount exceeds the per-transaction limit
```

Rejected attempts are not stored as records; inspect them by signature.

### `relay adapter list`

Shows the built-in `spl-token-transfer@1.0.0` adapter (program `TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA`, op `transfer`). The v2 external adapters (Jupiter, Orca, Kamino) are listed as `planned`.

### `relay dev`

Starts `solana-test-validator` with `--bpf-program 9yhz…9215 target/deploy/relay_core.so` (options: `--so`, `--ledger`, `--reset`, `--dry-run`). If the validator is not installed, it prints install instructions for Linux, macOS and Windows (WSL2) and exits non-zero. Build the program first with `anchor build`. Then use `relay --cluster localnet …`.

### `relay test`

Runs the checks available locally: `pnpm --filter @relay-protocol/sdk test`, plus `cargo test -p relay-policies` and `cargo test -p relay-core` when cargo is installed (relay-core only if `target/deploy/relay_core.so` exists). Prints a summary and exits non-zero if any check fails.

### `relay deploy`

Triggers the GitHub Actions workflow `deploy-devnet.yml` with `gh workflow run` (`--ref <branch>`, and `--yes` to skip the confirmation prompt). Without `gh`, it explains how to run the workflow from the GitHub UI. The CLI never handles program or deployer keys; they stay in repository secrets.

## Errors

Program errors are decoded to their RELAY names, with a hint about what to do next:

```
Error: RecipientNotApproved (6009): Recipient is not approved for this agent
  The transaction LANDED on-chain and was rejected by the program (fees were charged).
  Signature: 3uKH…
  Explorer:  https://explorer.solana.com/tx/3uKH…?cluster=devnet
  Hint: Approve the recipient wallet first: `relay agent allow-recipient <ea> <agent> <wallet>`.
```

## Tests

```bash
pnpm --filter @relay-protocol/cli test
```

The tests cover amount and expiry parsing, config loading and precedence, output formatting, error rendering, and command registration (`--help` for every command). There is also one read-only Devnet test (`relay account inspect <demo EA> --json`), which skips itself when Devnet is unreachable or rate-limited.
