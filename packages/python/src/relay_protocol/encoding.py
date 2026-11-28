"""Field encoders and amount helpers. Mirrors ``packages/sdk/src/encoding.ts``."""

from __future__ import annotations

import hashlib
import re
import uuid
from decimal import Decimal

from .constants import LABEL_LEN, PURPOSE_LEN

__all__ = [
    "ZERO_HASH",
    "decode_fixed_string",
    "encode_label",
    "encode_purpose",
    "from_base_units",
    "intent_hash",
    "new_request_id",
    "request_id_from_string",
    "request_id_to_string",
    "to_base_units",
]

ZERO_HASH = bytes(32)


def _fixed(raw: bytes, length: int) -> bytes:
    return raw + bytes(length - len(raw))


def encode_purpose(purpose: str) -> bytes:
    """Encode a human-readable purpose into the fixed 64-byte field (UTF-8, trimmed, zero-padded)."""
    raw = purpose.strip().encode("utf-8")
    if not raw:
        raise ValueError("purpose must not be empty")
    if len(raw) > PURPOSE_LEN:
        raise ValueError(f"purpose is {len(raw)} bytes; max {PURPOSE_LEN}")
    return _fixed(raw, PURPOSE_LEN)


def encode_label(label: str) -> bytes:
    """Encode an agent label into 32 bytes (UTF-8, zero-padded)."""
    raw = label.encode("utf-8")
    if len(raw) > LABEL_LEN:
        raise ValueError(f"label must be at most {LABEL_LEN} bytes")
    return _fixed(raw, LABEL_LEN)


def decode_fixed_string(data: bytes) -> str:
    """Decode a zero-padded UTF-8 byte field (stops at the first NUL)."""
    data = bytes(data)
    end = data.find(0)
    return (data if end == -1 else data[:end]).decode("utf-8", errors="replace")


def new_request_id() -> tuple[str, bytes]:
    """A fresh 16-byte request id (UUID v4) for off-chain idempotency. Returns ``(string, bytes)``."""
    u = uuid.uuid4()
    return str(u), u.bytes


def request_id_to_string(data: bytes) -> str:
    """Format 16 request-id bytes as a UUID string."""
    return str(uuid.UUID(bytes=bytes(data)))


def request_id_from_string(value: str) -> bytes:
    return uuid.UUID(value).bytes


def intent_hash(text: str) -> bytes:
    """SHA-256 commitment to the agent's reasoning or prompt, stored on-chain as ``intent_hash``."""
    return hashlib.sha256(text.encode("utf-8")).digest()


_AMOUNT_RE = re.compile(r"^\d+(\.\d+)?$")


def to_base_units(amount: str | int | Decimal, decimals: int) -> int:
    """Parse a decimal token amount (``"12.5"``) into integer base units for a mint's decimals.

    Floats are rejected on purpose: pass a string or :class:`~decimal.Decimal` to avoid rounding.
    """
    if isinstance(amount, bool) or isinstance(amount, float):
        raise TypeError("pass amounts as str, int or Decimal, not float")
    s = format(amount, "f") if isinstance(amount, Decimal) else str(amount).strip()
    if not _AMOUNT_RE.match(s):
        raise ValueError(f"invalid amount: {amount}")
    whole, _, frac = s.partition(".")
    if len(frac) > decimals:
        raise ValueError(f"amount has more than {decimals} decimal places")
    return int(whole) * 10**decimals + int(frac.ljust(decimals, "0") or "0")


def from_base_units(amount: int | str, decimals: int) -> str:
    """Format integer base units as a decimal string (no trailing zeros)."""
    v = int(amount)
    sign = "-" if v < 0 else ""
    v = abs(v)
    whole, rem = divmod(v, 10**decimals)
    frac = str(rem).rjust(decimals, "0").rstrip("0") if decimals else ""
    return f"{sign}{whole}.{frac}" if frac else f"{sign}{whole}"
