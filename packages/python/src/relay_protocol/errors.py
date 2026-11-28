"""Error decoding. Mirrors ``packages/sdk/src/errors.ts``.

Works on solders ``TransactionError`` objects (from ``getSignatureStatuses`` / simulation), on the
JSON form ``{"InstructionError": [0, {"Custom": 6012}]}``, on exceptions and on program logs.
"""

from __future__ import annotations

import json
import re
from collections.abc import Iterable
from dataclasses import dataclass
from typing import Any, Literal

from .idl import IDL

__all__ = ["ANCHOR_ERRORS", "RELAY_ERRORS", "RelayError", "RelayErrorInfo", "decode_relay_error", "relay_error_from_code"]

#: RELAY Core program errors from the IDL: code -> (name, message).
RELAY_ERRORS: dict[int, tuple[str, str]] = {e["code"]: (e["name"], e.get("msg", e["name"])) for e in IDL.get("errors", [])}

#: The Anchor framework errors RELAY's constraints can raise.
ANCHOR_ERRORS: dict[int, str] = {
    2000: "ConstraintMut",
    2001: "ConstraintHasOne",
    2002: "ConstraintSigner",
    2003: "ConstraintRaw",
    2006: "ConstraintSeeds",
    2012: "ConstraintAddress",
    2014: "ConstraintTokenMint",
    2015: "ConstraintTokenOwner",
    2040: "ConstraintDuplicateMutableAccount",
    3002: "AccountDiscriminatorMismatch",
    3007: "AccountOwnedByWrongProgram",
    3008: "InvalidProgramId",
    3012: "AccountNotInitialized",
}


@dataclass(frozen=True)
class RelayErrorInfo:
    name: str
    message: str
    source: Literal["relay", "anchor", "solana"]
    code: int | None = None

    def __str__(self) -> str:
        return f"{self.name}: {self.message}"


def relay_error_from_code(code: int) -> RelayErrorInfo:
    if code in RELAY_ERRORS:
        name, msg = RELAY_ERRORS[code]
        return RelayErrorInfo(name, msg, "relay", code)
    if code in ANCHOR_ERRORS:
        name = ANCHOR_ERRORS[code]
        return RelayErrorInfo(name, f"Anchor constraint failed: {name}", "anchor", code)
    return RelayErrorInfo(f"Custom({code})", f"Program error {code}", "solana", code)


_ERR_NUMBER = re.compile(r"Error Number: (\d+)")
_CUSTOM_HEX = re.compile(r"custom program error: 0x([0-9a-fA-F]+)")
_CUSTOM_REPR = re.compile(r"Custom\((\d+)\)")
_CUSTOM_JSON = re.compile(r'"Custom"\s*:\s*(\d+)')


def _custom_code(err: Any) -> int | None:
    if err is None:
        return None
    if isinstance(err, dict):
        ie = err.get("InstructionError")
        if isinstance(ie, (list, tuple)) and len(ie) == 2 and isinstance(ie[1], dict) and "Custom" in ie[1]:
            return int(ie[1]["Custom"])
        return None
    # solders: TransactionErrorInstructionError(index, InstructionErrorCustom(code))
    inner = getattr(err, "err", None)
    code = getattr(inner, "code", None)
    if isinstance(code, int):
        return code
    for pattern in (_CUSTOM_REPR, _CUSTOM_JSON):
        m = pattern.search(repr(err))
        if m:
            return int(m.group(1))
    return None


def decode_relay_error(err: Any, logs: Iterable[str] | None = None) -> RelayErrorInfo:
    """Decode an error from a transaction error, an exception, and/or program logs."""
    code = _custom_code(err)
    if code is not None:
        return relay_error_from_code(code)
    all_logs = list(logs or [])
    for line in all_logs:
        m = _ERR_NUMBER.search(line)
        if m:
            return relay_error_from_code(int(m.group(1)))
    for line in all_logs:
        m = _CUSTOM_HEX.search(line)
        if m:
            return relay_error_from_code(int(m.group(1), 16))
    text = str(err) if isinstance(err, BaseException) else (json.dumps(err) if isinstance(err, (dict, list)) else repr(err))
    m = _CUSTOM_HEX.search(text) or None
    if m:
        return relay_error_from_code(int(m.group(1), 16))
    return RelayErrorInfo("TransactionFailed", text or "unknown error", "solana")


class RelayError(Exception):
    """Raised by client helpers that need a successful transaction."""

    def __init__(self, info: RelayErrorInfo, signature: str | None = None, logs: list[str] | None = None) -> None:
        super().__init__(str(info))
        self.info = info
        self.signature = signature
        self.logs = logs or []
