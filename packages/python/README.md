# relay-protocol (Python SDK)

Python SDK for [RELAY](https://github.com/amoomustakim-hue/relay): programmable Execution Accounts with
on-chain agent permissions on Solana. It mirrors the TypeScript SDK (`packages/sdk`). Instruction encoding is
checked byte for byte against it.

- RELAY Core program (Devnet): `9yhzRYBeUKddHtsPbuCcSB9p76Syiz4H743t81Pw9215`
- Python >= 3.10, built on [`solders`](https://pypi.org/project/solders/) and
  [`solana`](https://pypi.org/project/solana/) (solana-py, async RPC)
- The program's Anchor IDL ships with the package (`relay_protocol/idl.json`). Discriminators, argument
  layouts, account layouts and error codes are all read from it.

## Install

```bash
pip install relay-protocol           # once published
pip install -e "packages/python[dev]"  # from a checkout
```

## Inspect an Execution Account

```python
import asyncio
from solders.pubkey import Pubkey
from relay_protocol import RelayClient, from_base_units

EA = Pubkey.from_string("HkQ1uGitESghUvVePpWxcKwqLpEsr4WXoQpEcCXTiH7")      # from docs/devnet-proof.md
DUSDC = Pubkey.from_string("8aYUnjjsonakBfx562YCAjD7cNMPNDfMb8HhJhokJPUg")

async def main():
    async with RelayClient.connect("devnet") as relay:          # read-only: no signer needed
        account = await relay.fetch_execution_account(EA)
        print(account.owner, account.status, account.agent_count)

        vault = await relay.fetch_vault(EA, DUSDC)
        print("vault:", from_base_units(vault.balance, vault.decimals), "dUSDC")   # 850

        for agent in await relay.list_agents(EA):
            print(agent.label, agent.status, agent.next_nonce, agent.approved_recipients)
        for policy in await relay.list_policies(EA):
            print(policy.max_per_tx, policy.daily_limit, policy.approval_limit)
        for record in await relay.list_records(EA):              # newest first
            print(record.nonce, record.outcome, record.amount, record.purpose)

asyncio.run(main())
```

## Agent transfer

```python
from solders.keypair import Keypair
from relay_protocol import RelayClient, intent_hash, to_base_units

async def pay(agent_key: Keypair, ea, mint, supplier):
    async with RelayClient.connect("devnet", agent_key) as agent:
        amount = to_base_units("20", 6)

        # Optional advisory check (the program is the only authority).
        check = await agent.preflight_transfer(ea, mint, supplier, amount)
        if not check.ok:
            print("would be rejected:", check.reason, "can escalate:", check.can_escalate)

        result = await agent.execute_transfer(
            ea, mint, supplier, amount, "invoice #1042",
            intent_hash=intent_hash("pay supplier for invoice 1042"),
        )
        if result.ok:
            print(result.outcome, result.record, result.explorer_url)    # "executed" or "blocked_by_breaker"
        else:
            # landed=True means it failed on-chain (e.g. with skip_preflight=True); False means simulation refused it.
            print(result.error.name, result.error.message, result.landed)

        # Above max_per_tx but within approval_limit: ask the owner.
        req = await agent.request_transfer(ea, mint, supplier, to_base_units("80", 6), "invoice #1044")
```

The agent and owner methods never handle private keys beyond the `Keypair` you pass in. Agent actions
(`execute_transfer`, `request_transfer`, `renounce`) return a result object with
`ok / landed / signature / error / logs / explorer_url` (plus `outcome`, `nonce`, `record` or `request`,
`request_id`) and never raise on program rejection. Owner actions raise `RelayError` on failure.

## Owner actions

`create_execution_account`, `set_guardian`, `suspend`, `reactivate`, `propose_owner`, `accept_owner`,
`register_asset`, `deposit`, `withdraw`, `configure_circuit_breaker`, `authorize_agent`, `update_agent`,
`add_approved_recipient` / `remove_approved_recipient`, `add_approved_program` / `remove_approved_program`,
`configure_policy`, `update_spending_limit`, `revoke_agent`, `approve_request`, `deny_request`,
`close_transaction_record`.

## Lower-level modules

| Module | Contents |
|---|---|
| `constants` | program id, seeds, `Ops`, `Outcome`, `PURPOSE_LEN`, `WINDOW_SECONDS`, field offsets |
| `pda` | `find_execution_account`, `find_vault`, `find_vault_token_account`, `find_agent_authorization`, `find_policy`, `find_record`, `find_request` |
| `encoding` | `encode_purpose`, `encode_label`, `new_request_id`, `intent_hash`, `to_base_units`, `from_base_units` |
| `accounts` | dataclasses with `decode()` / `encode()` for all six account types |
| `instructions` | a builder for every program instruction (`solders.instruction.Instruction`), plus the generic `build_instruction` |
| `errors` | `relay_error_from_code`, `decode_relay_error` (solders errors, JSON errors, logs) |
| `policy` | advisory mirror of the spend-limit and circuit-breaker logic |
| `idl` | the bundled IDL and the IDL-driven Borsh codec |

Borsh is implemented in `relay_protocol/idl.py` (about 150 lines, no extra dependency). RELAY uses only
primitive integers, pubkeys, fixed byte arrays, options, vecs, structs and unit enums, so a small local codec
driven by the IDL is easier to audit than a general-purpose library.

## Tests

```bash
cd packages/python
python -m venv .venv && .venv/bin/pip install -e ".[dev]"
.venv/bin/pytest                               # offline: parity, round-trips, errors, policy
RELAY_NETWORK_TESTS=1 .venv/bin/pytest         # also reads the Devnet demo accounts
```

`tests/fixtures/ts_parity.json` is generated from the TypeScript SDK:

```bash
pnpm install && pnpm --filter @relay-protocol/sdk build
node packages/python/tests/fixtures/gen.mjs
```

License: Apache-2.0
