"""Read-only Devnet tests against the accounts in docs/devnet-proof.md.

Skipped unless ``RELAY_NETWORK_TESTS=1``. ``RELAY_RPC_URL`` overrides the Devnet endpoint (the public
one rate-limits ``getProgramAccounts``, so each query is fetched once, with retries). Never sends a
transaction.
"""

from __future__ import annotations

import asyncio
import os
from typing import Any

import pytest
from solana.exceptions import SolanaRpcException
from solders.keypair import Keypair
from solders.pubkey import Pubkey

from relay_protocol import (
    RELAY_PROGRAM_ID,
    TOKEN_PROGRAM_ID,
    RelayClient,
    find_agent_authorization,
    find_execution_account,
    find_record,
    find_vault,
    from_base_units,
)

pytestmark = [
    pytest.mark.network,
    pytest.mark.skipif(os.environ.get("RELAY_NETWORK_TESTS") != "1", reason="set RELAY_NETWORK_TESTS=1"),
]

# From docs/devnet-proof.md
PROOF_EA = Pubkey.from_string("HkQ1uGitESghUvVePpWxcKwqLpEsr4WXoQpEcCXTiH7")
PROOF_OWNER = Pubkey.from_string("8zrkuFFsFu1dnMV4oY3XGuvFqahBU3xSCFsSvtasfVvY")
PROOF_AGENT = Pubkey.from_string("9coWy8xgpM516zGMo3Daccp95ZJDXizQoffG8dt2LNWL")
PROOF_SUPPLIER = Pubkey.from_string("3Hv4WkY6Bo1oyVFVxqMV6KrRMECyFZC2sBUTSUkFu7Sb")
DUSDC = Pubkey.from_string("8aYUnjjsonakBfx562YCAjD7cNMPNDfMb8HhJhokJPUg")
# Persistent demo account (one agent transfer of 20 dUSDC executed; vault holds 980).
DEMO_EA = Pubkey.from_string("HsXk1tTskb3BVt4epEk6iDRYgXMcEKA5izB4sHjZgtnr")


async def _retry(fn: Any, *args: Any) -> Any:
    delay = 2.0
    for attempt in range(6):
        try:
            return await fn(*args)
        except SolanaRpcException:
            if attempt == 5:
                raise
            await asyncio.sleep(delay)
            delay *= 2


async def _snapshot() -> dict[str, Any]:
    url = os.environ.get("RELAY_RPC_URL", "devnet")
    async with RelayClient.connect(url) as c:
        s: dict[str, Any] = {}
        s["ea"] = await _retry(c.fetch_execution_account, PROOF_EA)
        s["vault"] = await _retry(c.fetch_vault, PROOF_EA, DUSDC)
        s["vaults"] = await _retry(c.list_vaults, PROOF_EA)
        s["agent"] = await _retry(c.fetch_agent, PROOF_EA, PROOF_AGENT)
        s["agents"] = await _retry(c.list_agents, PROOF_EA)
        s["policy"] = await _retry(c.fetch_policy, PROOF_EA, PROOF_AGENT, DUSDC)
        s["policies"] = await _retry(c.list_policies, PROOF_EA)
        s["records"] = await _retry(c.list_records, PROOF_EA)
        s["requests"] = await _retry(c.list_requests, PROOF_EA)
        s["owned"] = await _retry(c.list_execution_accounts, PROOF_OWNER)
        s["demo_ea"] = await _retry(c.fetch_execution_account, DEMO_EA)
        s["demo_vaults"] = await _retry(c.list_vaults, DEMO_EA)
        s["demo_agents"] = await _retry(c.list_agents, DEMO_EA)
        s["demo_records"] = await _retry(c.list_records, DEMO_EA)
        # The revoked proof agent cannot transfer: the advisory preflight must say so (read-only).
        s["preflight"] = await _retry(
            lambda: c.preflight_transfer(PROOF_EA, DUSDC, PROOF_SUPPLIER, 1_000_000, agent=PROOF_AGENT)
        )
        return s


@pytest.fixture(scope="module")
def snap() -> dict[str, Any]:
    return asyncio.run(_snapshot())


def test_execution_account(snap: dict[str, Any]) -> None:
    ea = snap["ea"]
    assert ea.address == PROOF_EA == find_execution_account(ea.creator, ea.account_id, RELAY_PROGRAM_ID)
    assert ea.owner == PROOF_OWNER and ea.version == 1
    assert ea.status in ("active", "suspended") and ea.agent_count >= 1
    assert PROOF_EA in [a.address for a in snap["owned"]]


def test_vault_balance_850(snap: dict[str, Any]) -> None:
    v = snap["vault"]
    assert v.address == find_vault(PROOF_EA, DUSDC)
    assert v.mint == DUSDC and v.decimals == 6 and v.enabled
    assert v.balance == 850_000_000 and from_base_units(v.balance, v.decimals) == "850"
    assert v.total_deposited == 1_000_000_000
    assert v.total_executed == 150_000_000  # the supplier received 150 dUSDC
    assert [x.address for x in snap["vaults"]] == [v.address]


def test_agent_and_policy(snap: dict[str, Any]) -> None:
    a = snap["agent"]
    assert a.address == find_agent_authorization(PROOF_EA, PROOF_AGENT)
    assert a.status == "revoked" and a.label
    assert TOKEN_PROGRAM_ID in a.approved_programs and PROOF_SUPPLIER in a.approved_recipients
    assert a.next_nonce >= 4
    assert [x.address for x in snap["agents"]] == [a.address]
    p = snap["policy"]
    assert (p.max_per_tx, p.daily_limit, p.approval_limit) == (50_000_000, 300_000_000, 500_000_000)
    assert p.agent_authorization == a.address and p.mint == DUSDC
    assert [x.address for x in snap["policies"]] == [p.address]


def test_records(snap: dict[str, Any]) -> None:
    recs = snap["records"]
    assert len(recs) == 4
    assert {"executed", "blocked_by_breaker", "approved_by_owner"} <= {r.outcome for r in recs}
    agent_auth = find_agent_authorization(PROOF_EA, PROOF_AGENT)
    for r in recs:
        assert r.address == find_record(agent_auth, r.nonce)
        assert r.execution_account == PROOF_EA and r.agent == PROOF_AGENT and r.mint == DUSDC
        assert r.recipient_owner == PROOF_SUPPLIER and r.target_program == TOKEN_PROGRAM_ID
        assert r.purpose and len(r.request_id) == 36
    # moved = executed + approved (blocked rows move nothing)
    moved = sum(r.amount for r in recs if r.outcome != "blocked_by_breaker")
    assert moved == 150_000_000
    assert [r.timestamp for r in recs] == sorted((r.timestamp for r in recs), reverse=True)
    assert snap["requests"] == []  # the only request was approved and closed


def test_preflight_reports_revoked_agent(snap: dict[str, Any]) -> None:
    pf = snap["preflight"]
    assert not pf.ok and pf.reason in ("AgentRevoked", "AccountSuspended")


def test_demo_account(snap: dict[str, Any]) -> None:
    assert snap["demo_ea"].address == DEMO_EA
    vaults = snap["demo_vaults"]
    assert len(vaults) >= 1
    assert any(v.balance == 980_000_000 for v in vaults)
    assert len(snap["demo_agents"]) >= 1
    assert any(r.outcome == "executed" and r.amount == 20_000_000 for r in snap["demo_records"])


def test_throwaway_signer_is_never_used() -> None:
    # Sanity: constructing a client with a throwaway key does not touch the network.
    client = RelayClient.connect("devnet", Keypair())
    assert client.pubkey is not None
    asyncio.run(client.close())
