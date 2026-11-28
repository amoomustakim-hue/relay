"""Typed views of RELAY Core accounts, decoded from raw account data via the bundled IDL.

Each class has ``decode(data, address=None)`` (checks the 8-byte Anchor discriminator) and
``encode()`` (discriminator + Borsh, useful for tests and fixtures). Fixed byte fields are surfaced in
friendly form: labels and purposes as ``str``, request ids as UUID strings, intent hashes as hex (or
``None`` when all zeros), record outcomes as ``"executed" | "blocked_by_breaker" | "approved_by_owner"``.
"""

from __future__ import annotations

import dataclasses
from dataclasses import dataclass, field
from typing import Any, ClassVar, Literal, TypeVar

from solders.pubkey import Pubkey

from .constants import Outcome, outcome_name
from .encoding import decode_fixed_string, request_id_from_string, request_id_to_string
from .idl import account_discriminator, decode_account, encode_account

__all__ = [
    "ACCOUNT_TYPES",
    "AgentAuthorization",
    "ExecutionAccount",
    "ExecutionPolicy",
    "ExecutionRequest",
    "RelayAccount",
    "TransactionRecord",
    "VaultAccount",
    "decode_any_account",
]

T = TypeVar("T", bound="RelayAccount")


def _pad(raw: bytes, n: int) -> bytes:
    if len(raw) > n:
        raise ValueError(f"value is {len(raw)} bytes; max {n}")
    return raw + bytes(n - len(raw))


def _hash_out(b: bytes) -> str | None:
    return None if not any(b) else bytes(b).hex()


def _hash_in(h: str | None) -> bytes:
    return bytes(32) if h is None else bytes.fromhex(h)


@dataclass
class RelayAccount:
    """Base class: subclasses declare ``IDL_NAME`` and optional field converters."""

    IDL_NAME: ClassVar[str]
    #: field -> (from_raw, to_raw) converters between the Borsh value and the dataclass value.
    _CONVERTERS: ClassVar[dict[str, tuple[Any, Any]]] = {}

    @classmethod
    def discriminator(cls) -> bytes:
        return account_discriminator(cls.IDL_NAME)

    @classmethod
    def decode(cls: type[T], data: bytes, address: Pubkey | None = None) -> T:
        raw = decode_account(cls.IDL_NAME, bytes(data))
        kwargs = {k: (cls._CONVERTERS[k][0](v) if k in cls._CONVERTERS else v) for k, v in raw.items()}
        return cls(address=address, **kwargs)  # type: ignore[call-arg]

    def to_raw(self) -> dict[str, Any]:
        out: dict[str, Any] = {}
        for f in dataclasses.fields(self):
            if not f.metadata.get("layout", True):
                continue
            v = getattr(self, f.name)
            out[f.name] = self._CONVERTERS[f.name][1](v) if f.name in self._CONVERTERS else v
        return out

    def encode(self) -> bytes:
        return encode_account(self.IDL_NAME, self.to_raw())


def _extra(default: Any = None) -> Any:
    """A dataclass field that is not part of the on-chain layout."""
    return field(default=default, metadata={"layout": False}, compare=False)


def _reserved(n: int) -> Any:
    return field(default=bytes(n), repr=False)



@dataclass
class ExecutionAccount(RelayAccount):
    IDL_NAME: ClassVar[str] = "ExecutionAccount"

    version: int
    bump: int
    creator: Pubkey
    account_id: int
    owner: Pubkey
    pending_owner: Pubkey | None
    guardian: Pubkey | None
    status: Literal["active", "suspended"]
    agent_count: int
    created_at: int
    updated_at: int
    reserved: bytes = _reserved(64)
    address: Pubkey | None = _extra()


@dataclass
class VaultAccount(RelayAccount):
    IDL_NAME: ClassVar[str] = "VaultAccount"

    version: int
    bump: int
    execution_account: Pubkey
    mint: Pubkey
    token_account: Pubkey
    decimals: int
    enabled: bool
    total_deposited: int
    total_withdrawn: int
    total_executed: int
    total_shares: int
    breaker_limit: int
    breaker_window_start: int
    breaker_spent: int
    reserved: bytes = _reserved(32)
    address: Pubkey | None = _extra()
    #: Token balance of ``token_account`` (base units); filled in by :class:`RelayClient`.
    balance: int | None = _extra()


@dataclass
class AgentAuthorization(RelayAccount):
    IDL_NAME: ClassVar[str] = "AgentAuthorization"
    _CONVERTERS: ClassVar[dict[str, tuple[Any, Any]]] = {
        "label": (decode_fixed_string, lambda s: _pad(s.encode("utf-8"), 32)),
    }

    version: int
    bump: int
    execution_account: Pubkey
    agent: Pubkey
    label: str
    status: Literal["active", "revoked"]
    allowed_ops: int
    approved_programs: list[Pubkey]
    approved_recipients: list[Pubkey]
    expires_at: int | None
    next_nonce: int
    last_executed_at: int
    created_at: int
    reserved: bytes = _reserved(32)
    address: Pubkey | None = _extra()


@dataclass
class ExecutionPolicy(RelayAccount):
    IDL_NAME: ClassVar[str] = "ExecutionPolicy"

    version: int
    bump: int
    execution_account: Pubkey
    agent_authorization: Pubkey
    mint: Pubkey
    decimals: int
    max_per_tx: int
    daily_limit: int
    approval_limit: int
    window_start: int
    spent_in_window: int
    lifetime_spent: int
    tx_count: int
    reserved: bytes = _reserved(32)
    address: Pubkey | None = _extra()


_COMMON_REQ_CONVERTERS: dict[str, tuple[Any, Any]] = {
    "request_id": (request_id_to_string, request_id_from_string),
    "purpose": (decode_fixed_string, lambda s: _pad(s.encode("utf-8"), 64)),
    "intent_hash": (_hash_out, _hash_in),
}


@dataclass
class TransactionRecord(RelayAccount):
    IDL_NAME: ClassVar[str] = "TransactionRecord"
    _CONVERTERS: ClassVar[dict[str, tuple[Any, Any]]] = {
        **_COMMON_REQ_CONVERTERS,
        "outcome": (outcome_name, lambda name: int(Outcome[name.upper()])),
    }

    version: int
    bump: int
    execution_account: Pubkey
    agent_authorization: Pubkey
    agent: Pubkey
    nonce: int
    request_id: str
    target_program: Pubkey
    operation: int
    mint: Pubkey
    destination: Pubkey
    recipient_owner: Pubkey
    amount: int
    slot: int
    timestamp: int
    rent_payer: Pubkey
    outcome: Literal["executed", "blocked_by_breaker", "approved_by_owner"]
    purpose: str
    intent_hash: str | None
    address: Pubkey | None = _extra()


@dataclass
class ExecutionRequest(RelayAccount):
    IDL_NAME: ClassVar[str] = "ExecutionRequest"
    _CONVERTERS: ClassVar[dict[str, tuple[Any, Any]]] = _COMMON_REQ_CONVERTERS

    version: int
    bump: int
    execution_account: Pubkey
    agent_authorization: Pubkey
    agent: Pubkey
    nonce: int
    request_id: str
    mint: Pubkey
    destination: Pubkey
    recipient_owner: Pubkey
    amount: int
    purpose: str
    intent_hash: str | None
    created_at: int
    expires_at: int
    rent_payer: Pubkey
    address: Pubkey | None = _extra()


ACCOUNT_TYPES: tuple[type[RelayAccount], ...] = (
    ExecutionAccount,
    VaultAccount,
    AgentAuthorization,
    ExecutionPolicy,
    TransactionRecord,
    ExecutionRequest,
)


def decode_any_account(data: bytes, address: Pubkey | None = None) -> RelayAccount:
    """Decode any RELAY account by its discriminator."""
    head = bytes(data[:8])
    for cls in ACCOUNT_TYPES:
        if cls.discriminator() == head:
            return cls.decode(data, address)
    raise ValueError("not a RELAY Core account (unknown discriminator)")
