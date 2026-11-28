"""Byte-for-byte parity with the TypeScript SDK (fixtures from tests/fixtures/gen.mjs)."""

from __future__ import annotations

import json
from pathlib import Path

import pytest
from solders.pubkey import Pubkey

from relay_protocol import (
    RELAY_PROGRAM_ID,
    AgentAuthorization,
    ExecutionAccount,
    VaultAccount,
    encode_label,
    encode_purpose,
    find_agent_authorization,
    find_execution_account,
    find_policy,
    find_record,
    find_request,
    find_vault,
    find_vault_token_account,
    from_base_units,
    instructions as ix,
    intent_hash,
    request_id_to_string,
    to_base_units,
)
from relay_protocol.idl import IDL

FIX = json.loads((Path(__file__).parent / "fixtures" / "ts_parity.json").read_text(encoding="utf-8"))


def P(s: str | None) -> Pubkey | None:
    return None if s is None else Pubkey.from_string(s)


def test_program_id() -> None:
    assert str(RELAY_PROGRAM_ID) == FIX["program_id"]


def test_pdas() -> None:
    p = FIX["pdas"]
    owner, agent, mint = (P(p["inputs"][k]) for k in ("owner", "agent", "mint"))
    ea = find_execution_account(owner, 0)
    auth = find_agent_authorization(ea, agent)
    assert str(ea) == p["execution_account_0"]
    assert str(find_execution_account(owner, 7)) == p["execution_account_7"]
    assert str(find_execution_account(owner, 2**64 - 1)) == p["execution_account_max"]
    assert str(find_vault(ea, mint)) == p["vault"]
    assert str(find_vault_token_account(ea, mint)) == p["vault_token_account"]
    assert str(auth) == p["agent_authorization"]
    assert str(find_policy(auth, mint)) == p["policy"]
    assert str(find_record(auth, 0)) == p["record_0"]
    assert str(find_record(auth, 5)) == p["record_5"]
    assert str(find_request(auth, 3)) == p["request_3"]


def _build(name: str, i: dict) -> object:
    """Call the typed Python builder for fixture case ``name`` with its recorded inputs."""
    pk = {k: P(v) if isinstance(v, str) and len(v) >= 32 and k not in ("request_id", "intent_hash", "purpose") else v for k, v in i.items()}
    n = lambda k: int(i[k]) if i[k] is not None else None  # noqa: E731
    match name:
        case "initialize_execution_account":
            return ix.initialize_execution_account(pk["creator"], i["account_id"], P(i["guardian"]))
        case "update_execution_account":
            return ix.update_execution_account(pk["owner"], pk["execution_account"], P(i["guardian"]))
        case "suspend_execution_account":
            return ix.suspend_execution_account(pk["authority"], pk["execution_account"])
        case "reactivate_execution_account":
            return ix.reactivate_execution_account(pk["owner"], pk["execution_account"])
        case "propose_owner":
            return ix.propose_owner(pk["owner"], pk["execution_account"], pk["new_owner"])
        case "accept_owner":
            return ix.accept_owner(pk["new_owner"], pk["execution_account"])
        case "register_asset":
            return ix.register_asset(pk["owner"], pk["execution_account"], pk["mint"])
        case "deposit":
            return ix.deposit(pk["depositor"], pk["execution_account"], pk["mint"], n("amount"), pk["source"])
        case "withdraw":
            return ix.withdraw(pk["owner"], pk["execution_account"], pk["mint"], n("amount"), pk["destination"])
        case "configure_circuit_breaker":
            return ix.configure_circuit_breaker(pk["owner"], pk["execution_account"], pk["mint"], n("limit"))
        case "authorize_agent":
            return ix.authorize_agent(
                pk["owner"], pk["execution_account"], pk["agent"], i["label"], i["allowed_ops"], n("expires_at")
            )
        case "update_agent":
            return ix.update_agent(pk["owner"], pk["execution_account"], pk["agent"], i["allowed_ops"], n("expires_at"))
        case "add_approved_recipient" | "remove_approved_recipient":
            return getattr(ix, name)(pk["owner"], pk["execution_account"], pk["agent"], pk["recipient"])
        case "add_approved_program" | "remove_approved_program":
            return getattr(ix, name)(pk["owner"], pk["execution_account"], pk["agent"], pk["program"])
        case "configure_policy" | "update_spending_limit":
            return getattr(ix, name)(
                pk["owner"], pk["execution_account"], pk["agent"], pk["mint"],
                n("max_per_tx"), n("daily_limit"), n("approval_limit"),
            )
        case "revoke_agent":
            return ix.revoke_agent(pk["authority"], pk["execution_account"], pk["agent"])
        case "renounce_agent":
            return ix.renounce_agent(pk["agent"], pk["execution_account"])
        case "execute_transfer":
            return ix.execute_transfer(
                pk["agent"], pk["execution_account"], pk["mint"], pk["destination"], n("amount"), n("nonce"),
                bytes.fromhex(i["request_id"]), i["purpose"], bytes.fromhex(i["intent_hash"]), payer=pk["payer"],
            )
        case "request_transfer":
            return ix.request_transfer(
                pk["agent"], pk["execution_account"], pk["mint"], pk["destination"], n("amount"), n("nonce"),
                bytes.fromhex(i["request_id"]), i["purpose"], bytes.fromhex(i["intent_hash"]), i["ttl_seconds"],
                payer=pk["payer"],
            )
        case "approve_request":
            return ix.approve_request(
                pk["owner"], pk["execution_account"], pk["agent_authorization"], pk["mint"], pk["destination"],
                n("nonce"), pk["rent_payer"],
            )
        case "deny_request":
            return ix.deny_request(pk["authority"], pk["execution_account"], pk["execution_request"], pk["rent_payer"])
        case "close_transaction_record":
            return ix.close_transaction_record(
                pk["owner"], pk["execution_account"], pk["transaction_record"], pk["rent_payer"]
            )
    raise AssertionError(f"no builder for {name}")


def test_every_idl_instruction_has_a_fixture() -> None:
    assert {c["name"] for c in FIX["instructions"]} == {i["name"] for i in IDL["instructions"]}


@pytest.mark.parametrize("case", FIX["instructions"], ids=lambda c: f"{c['name']}")
def test_instruction_matches_ts(case: dict) -> None:
    built = _build(case["name"], case["inputs"])
    assert str(built.program_id) == case["program_id"]
    assert bytes(built.data).hex() == case["data"]
    got = [{"pubkey": str(m.pubkey), "is_signer": m.is_signer, "is_writable": m.is_writable} for m in built.accounts]
    assert got == case["keys"]


@pytest.mark.parametrize("case", FIX["accounts"], ids=lambda c: c["name"])
def test_decode_ts_encoded_account(case: dict) -> None:
    cls = {"ExecutionAccount": ExecutionAccount, "AgentAuthorization": AgentAuthorization, "VaultAccount": VaultAccount}[
        case["name"]
    ]
    data = bytes.fromhex(case["data"])
    acc = cls.decode(data)
    for k, want in case["expected"].items():
        got = getattr(acc, k)
        if isinstance(got, Pubkey):
            got = str(got)
        elif isinstance(got, list):
            got = [str(x) for x in got]
        elif isinstance(got, int) and isinstance(want, str) and not isinstance(got, bool):
            want = int(want)
        assert got == want, k
    # Re-encoding reproduces the TS bytes exactly.
    assert acc.encode() == data


def test_encoding_helpers() -> None:
    e = FIX["encoding"]
    assert encode_purpose(e["purpose"]["input"]).hex() == e["purpose"]["bytes"]
    assert encode_label(e["label"]["input"]).hex() == e["label"]["bytes"]
    assert intent_hash(e["intent_hash"]["input"]).hex() == e["intent_hash"]["hex"]
    assert request_id_to_string(bytes.fromhex(e["request_id"]["bytes"])) == e["request_id"]["string"]
    for amount, decimals, want in e["base_units"]:
        assert to_base_units(amount, decimals) == int(want)
    for amount, decimals, want in e["from_base_units"]:
        assert from_base_units(int(amount), decimals) == want
