"""Offline unit tests: account round-trips, codec edge cases, errors, policy mirror, client plumbing."""

from __future__ import annotations

from types import SimpleNamespace

import pytest
from solana.rpc.core import RPCException
from solders.keypair import Keypair
from solders.pubkey import Pubkey
from solders.transaction_status import InstructionErrorCustom, TransactionErrorInstructionError

from relay_protocol import (
    TOKEN_PROGRAM_ID,
    AgentAuthorization,
    ExecutionAccount,
    ExecutionPolicy,
    ExecutionRequest,
    RelayClient,
    TransactionRecord,
    VaultAccount,
    decode_any_account,
    decode_relay_error,
    encode_purpose,
    find_agent_authorization,
    find_execution_account,
    from_base_units,
    instructions as ix,
    intent_hash,
    outcome_name,
    relay_error_from_code,
    to_base_units,
)
from relay_protocol.idl import BorshError, decode_type, encode_instruction_data, encode_type
from relay_protocol.policy import (
    SpendLimits,
    SpendState,
    authorize_spend,
    breaker_would_trip,
    has_op,
    is_expired,
    remaining_allowance,
)


def k() -> Pubkey:
    return Keypair().pubkey()


# --------------------------------------------------------------------------- account round-trips

SAMPLES = [
    ExecutionAccount(
        version=1, bump=255, creator=k(), account_id=2**64 - 1, owner=k(), pending_owner=k(), guardian=None,
        status="suspended", agent_count=65535, created_at=-(2**63), updated_at=2**63 - 1,
    ),
    VaultAccount(
        version=1, bump=7, execution_account=k(), mint=k(), token_account=k(), decimals=6, enabled=False,
        total_deposited=2**128 - 1, total_withdrawn=1, total_executed=2, total_shares=0, breaker_limit=60_000_000,
        breaker_window_start=1_764_333_000, breaker_spent=50_000_000,
    ),
    AgentAuthorization(
        version=1, bump=1, execution_account=k(), agent=k(), label="bot ✓", status="active", allowed_ops=1,
        approved_programs=[TOKEN_PROGRAM_ID], approved_recipients=[k() for _ in range(16)], expires_at=None,
        next_nonce=42, last_executed_at=0, created_at=1,
    ),
    ExecutionPolicy(
        version=1, bump=2, execution_account=k(), agent_authorization=k(), mint=k(), decimals=6, max_per_tx=50,
        daily_limit=300, approval_limit=500, window_start=10, spent_in_window=20, lifetime_spent=2**100, tx_count=3,
    ),
    TransactionRecord(
        version=1, bump=3, execution_account=k(), agent_authorization=k(), agent=k(), nonce=7,
        request_id="0d1f8f8e-3c2b-4a59-8f0e-6a7f1f2b3c4d", target_program=TOKEN_PROGRAM_ID, operation=1, mint=k(),
        destination=k(), recipient_owner=k(), amount=20_000_000, slot=123, timestamp=1_764_333_479, rent_payer=k(),
        outcome="blocked_by_breaker", purpose="invoice #1042", intent_hash=intent_hash("why").hex(),
    ),
    ExecutionRequest(
        version=1, bump=4, execution_account=k(), agent_authorization=k(), agent=k(), nonce=8,
        request_id="00000000-0000-4000-8000-000000000000", mint=k(), destination=k(), recipient_owner=k(),
        amount=80_000_000, purpose="x" * 64, intent_hash=None, created_at=5, expires_at=86_405, rent_payer=k(),
    ),
]


@pytest.mark.parametrize("acc", SAMPLES, ids=lambda a: type(a).__name__)
def test_account_round_trip(acc) -> None:
    data = acc.encode()
    assert data[:8] == type(acc).discriminator()
    back = type(acc).decode(data)
    assert back == acc
    assert decode_any_account(data) == acc
    assert back.encode() == data


def test_decode_rejects_wrong_discriminator() -> None:
    data = SAMPLES[0].encode()
    with pytest.raises(BorshError):
        VaultAccount.decode(data)
    with pytest.raises(ValueError):
        decode_any_account(b"\x00" * 64)


def test_decode_accepts_trailing_padding() -> None:
    data = SAMPLES[2].encode() + bytes(500)  # on-chain accounts are allocated at max size
    assert AgentAuthorization.decode(data) == SAMPLES[2]


def test_truncated_data_raises() -> None:
    with pytest.raises(BorshError):
        ExecutionAccount.decode(SAMPLES[0].encode()[:50])


# --------------------------------------------------------------------------- codec edges


def test_borsh_primitives() -> None:
    assert encode_type("u64", 1) == b"\x01" + bytes(7)
    assert encode_type("i64", -1) == b"\xff" * 8
    assert encode_type({"option": "i64"}, None) == b"\x00"
    assert encode_type({"vec": "u16"}, [1, 2]) == b"\x02\x00\x00\x00\x01\x00\x02\x00"
    assert decode_type({"option": "pubkey"}, b"\x00") == (None, 1)
    with pytest.raises(BorshError):
        encode_type("u8", 256)
    with pytest.raises(BorshError):
        encode_type("u64", -1)
    with pytest.raises(BorshError):
        encode_type({"array": ["u8", 16]}, bytes(15))


def test_instruction_data_rejects_bad_args() -> None:
    with pytest.raises(BorshError):
        encode_instruction_data("deposit", {})
    with pytest.raises(BorshError):
        encode_instruction_data("deposit", {"amount": 1, "extra": 2})
    with pytest.raises(ValueError):
        ix.build_instruction("deposit", {"amount": 1}, {"depositor": k()})


def test_execute_transfer_flags_and_payer_default() -> None:
    agent, ea, mint, dest = k(), k(), k(), k()
    built = ix.execute_transfer(agent, ea, mint, dest, 1, 0, bytes(16), "p")
    assert built.accounts[0].pubkey == agent and built.accounts[0].is_signer and not built.accounts[0].is_writable
    assert built.accounts[1].pubkey == agent and built.accounts[1].is_signer and built.accounts[1].is_writable
    with pytest.raises(ValueError):
        ix.execute_transfer(agent, ea, mint, dest, 1, 0, bytes(15), "p")


# --------------------------------------------------------------------------- encoding


def test_amounts() -> None:
    assert to_base_units("12.5", 6) == 12_500_000
    assert to_base_units(3, 2) == 300
    for bad in ("1.2345678", "-1", "1e3", "abc", ""):
        with pytest.raises(ValueError):
            to_base_units(bad, 6)
    with pytest.raises(TypeError):
        to_base_units(1.5, 6)  # type: ignore[arg-type]
    assert from_base_units(850_000_000, 6) == "850"
    assert from_base_units(5, 0) == "5"


def test_purpose_bounds() -> None:
    assert len(encode_purpose("  hi  ")) == 64 and encode_purpose("hi")[:2] == b"hi"
    with pytest.raises(ValueError):
        encode_purpose("   ")
    with pytest.raises(ValueError):
        encode_purpose("x" * 65)
    assert outcome_name(2) == "approved_by_owner"
    with pytest.raises(ValueError):
        outcome_name(9)


# --------------------------------------------------------------------------- errors


def test_error_lookup() -> None:
    e = relay_error_from_code(6000)
    assert (e.name, e.source) == ("AccountSuspended", "relay")
    assert relay_error_from_code(2006).name == "ConstraintSeeds"
    assert relay_error_from_code(1).source == "solana"


def test_decode_error_forms() -> None:
    solders_err = TransactionErrorInstructionError(1, InstructionErrorCustom(6000))
    assert decode_relay_error(solders_err).name == "AccountSuspended"
    assert decode_relay_error({"InstructionError": [0, {"Custom": 6000}]}).name == "AccountSuspended"
    logs = ["Program log: AnchorError ... Error Code: AccountSuspended. Error Number: 6000. Error Message: x."]
    assert decode_relay_error(None, logs).code == 6000
    assert decode_relay_error(None, ["Program x failed: custom program error: 0x1770"]).code == 6000
    assert decode_relay_error(RuntimeError("boom")).name == "TransactionFailed"


# --------------------------------------------------------------------------- policy mirror


def test_policy_mirror() -> None:
    limits = SpendLimits(max_per_tx=50, daily_limit=300)
    state = SpendState(window_start=1_000, spent_in_window=280)
    assert authorize_spend(limits, state, 1_001, 51).reason == "ExceedsPerTransactionLimit"
    assert authorize_spend(limits, state, 1_001, 21).reason == "ExceedsDailyLimit"
    assert authorize_spend(limits, state, 1_001, 0).reason == "ZeroAmount"
    assert authorize_spend(SpendLimits(60, 50), state, 1_001, 1).reason == "InvalidLimits"
    ok = authorize_spend(limits, state, 1_001, 20)
    assert ok.ok and ok.next == SpendState(1_000, 300)
    # window rolls over after 24h
    assert authorize_spend(limits, state, 1_000 + 86_400, 50).next == SpendState(87_400, 50)
    assert remaining_allowance(limits, state, 1_001) == 20
    assert remaining_allowance(limits, state, 90_000) == 50
    assert breaker_would_trip(60, SpendState(1_000, 50), 1_001, 20)
    assert not breaker_would_trip(0, SpendState(1_000, 50), 1_001, 10**9)
    assert is_expired(10, 10) and not is_expired(None, 10)
    assert has_op(1) and not has_op(0) and not has_op(1, 0)


# --------------------------------------------------------------------------- client plumbing (fake RPC)


class FakeRpc:
    """Just enough of AsyncClient for RelayClient.send()."""

    def __init__(self, *, reject: bool = False, status_err: object = None) -> None:
        self.reject, self.status_err, self.sent = reject, status_err, []

    async def get_latest_blockhash(self, commitment=None):
        from solders.hash import Hash

        return SimpleNamespace(value=SimpleNamespace(blockhash=Hash.default(), last_valid_block_height=100))

    async def send_raw_transaction(self, txn, opts=None):
        self.sent.append((txn, opts))
        if self.reject:
            sim = SimpleNamespace(err=TransactionErrorInstructionError(0, InstructionErrorCustom(6000)), logs=["l1"])
            raise RPCException(SimpleNamespace(data=sim, message="Transaction simulation failed"))
        from solders.signature import Signature

        return SimpleNamespace(value=Signature.default())

    async def get_signature_statuses(self, sigs):
        from solders.transaction_status import TransactionConfirmationStatus

        return SimpleNamespace(
            value=[SimpleNamespace(confirmation_status=TransactionConfirmationStatus.Confirmed, err=self.status_err)]
        )

    async def get_block_height(self, commitment=None):
        return SimpleNamespace(value=1)

    async def get_transaction(self, sig, **kw):
        meta = SimpleNamespace(log_messages=["Program log: Error Number: 6000."])
        return SimpleNamespace(value=SimpleNamespace(transaction=SimpleNamespace(meta=meta)))


async def test_send_success_and_skip_preflight() -> None:
    rpc = FakeRpc()
    client = RelayClient(rpc, Keypair())  # type: ignore[arg-type]
    res = await client.send([ix.renounce_agent(client.pubkey, k())], skip_preflight=True)
    assert res.ok and res.landed and res.signature and res.explorer_url
    assert rpc.sent[0][1].skip_preflight is True


async def test_send_preflight_rejection() -> None:
    client = RelayClient(FakeRpc(reject=True), Keypair())  # type: ignore[arg-type]
    res = await client.send([ix.renounce_agent(client.pubkey, k())])
    assert not res.ok and not res.landed and res.signature is None
    assert res.error and res.error.name == "AccountSuspended" and res.logs == ["l1"]


async def test_send_landed_failure() -> None:
    err = TransactionErrorInstructionError(0, InstructionErrorCustom(6000))
    client = RelayClient(FakeRpc(status_err=err), Keypair())  # type: ignore[arg-type]
    res = await client.send([ix.renounce_agent(client.pubkey, k())])
    assert not res.ok and res.landed and res.signature
    assert res.error and res.error.name == "AccountSuspended" and res.logs


def test_readonly_client_has_no_pubkey() -> None:
    client = RelayClient(FakeRpc())  # type: ignore[arg-type]
    with pytest.raises(ValueError):
        _ = client.pubkey
    owner = k()
    assert find_agent_authorization(find_execution_account(owner), owner) != owner
