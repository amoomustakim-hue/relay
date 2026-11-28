"""The RELAY Core Anchor IDL and a small Borsh codec driven by it.

The IDL ships with this package as ``idl.json`` (copied from ``packages/sdk/src/idl.ts``). Instruction
data, account layouts, discriminators and error codes are all read from it, so a program upgrade only
requires refreshing that file.

Borsh is implemented here (about 100 lines) instead of pulling in a dependency: RELAY only uses the
primitive types below, and a local codec keeps byte-level behaviour explicit and auditable.

Python value conventions:

* ``u8``..``u128`` / ``i8``..``i128`` -> ``int``; ``bool`` -> ``bool``
* ``pubkey`` -> :class:`solders.pubkey.Pubkey` (``str`` accepted when encoding)
* ``[u8; N]`` arrays -> ``bytes``; other arrays and ``vec`` -> ``list``
* ``option<T>`` -> ``None`` or the value
* defined structs -> ``dict`` keyed by the IDL (snake_case) field names
* defined unit-variant enums -> the variant name in snake_case (e.g. ``"active"``)
"""

from __future__ import annotations

import json
import re
import struct
from functools import lru_cache
from importlib import resources
from typing import Any

from solders.pubkey import Pubkey

__all__ = [
    "IDL",
    "BorshError",
    "account_discriminator",
    "decode_account",
    "decode_type",
    "encode_account",
    "encode_instruction_data",
    "encode_type",
    "idl_account_def",
    "idl_instruction",
]


class BorshError(ValueError):
    """Raised when data cannot be encoded or decoded."""


@lru_cache(maxsize=1)
def _load_idl() -> dict[str, Any]:
    return json.loads(resources.files(__package__).joinpath("idl.json").read_text(encoding="utf-8"))


IDL: dict[str, Any] = _load_idl()

_TYPES: dict[str, dict[str, Any]] = {t["name"]: t["type"] for t in IDL.get("types", [])}
_INSTRUCTIONS: dict[str, dict[str, Any]] = {ix["name"]: ix for ix in IDL["instructions"]}
_ACCOUNTS: dict[str, dict[str, Any]] = {a["name"]: a for a in IDL["accounts"]}

_INTS: dict[str, tuple[int, bool]] = {
    "u8": (1, False),
    "i8": (1, True),
    "u16": (2, False),
    "i16": (2, True),
    "u32": (4, False),
    "i32": (4, True),
    "u64": (8, False),
    "i64": (8, True),
    "u128": (16, False),
    "i128": (16, True),
}


def _snake(name: str) -> str:
    return re.sub(r"(?<!^)(?=[A-Z])", "_", name).lower()


def idl_instruction(name: str) -> dict[str, Any]:
    try:
        return _INSTRUCTIONS[name]
    except KeyError:
        raise KeyError(f"unknown RELAY instruction: {name}") from None


def idl_account_def(name: str) -> dict[str, Any]:
    try:
        return _ACCOUNTS[name]
    except KeyError:
        raise KeyError(f"unknown RELAY account type: {name}") from None


def account_discriminator(name: str) -> bytes:
    return bytes(idl_account_def(name)["discriminator"])


# --------------------------------------------------------------------------- encoding


def _as_pubkey(v: Any) -> Pubkey:
    if isinstance(v, Pubkey):
        return v
    if isinstance(v, str):
        return Pubkey.from_string(v)
    if isinstance(v, (bytes, bytearray)) and len(v) == 32:
        return Pubkey.from_bytes(bytes(v))
    raise BorshError(f"expected a public key, got {v!r}")


def encode_type(ty: Any, value: Any) -> bytes:
    """Borsh-encode ``value`` as IDL type ``ty``."""
    if isinstance(ty, str):
        if ty in _INTS:
            size, signed = _INTS[ty]
            if isinstance(value, bool) or not isinstance(value, int):
                raise BorshError(f"{ty} expects an int, got {value!r}")
            try:
                return value.to_bytes(size, "little", signed=signed)
            except OverflowError:
                raise BorshError(f"{value} does not fit in {ty}") from None
        if ty == "bool":
            if not isinstance(value, bool):
                raise BorshError(f"bool expects a bool, got {value!r}")
            return b"\x01" if value else b"\x00"
        if ty == "pubkey":
            return bytes(_as_pubkey(value))
        if ty == "string":
            raw = value.encode("utf-8")
            return struct.pack("<I", len(raw)) + raw
        if ty == "bytes":
            raw = bytes(value)
            return struct.pack("<I", len(raw)) + raw
        raise BorshError(f"unsupported IDL type {ty!r}")
    if "option" in ty:
        return b"\x00" if value is None else b"\x01" + encode_type(ty["option"], value)
    if "array" in ty:
        inner, length = ty["array"]
        items = list(value)
        if len(items) != length:
            raise BorshError(f"array expects {length} items, got {len(items)}")
        if inner == "u8":
            return bytes(items)
        return b"".join(encode_type(inner, v) for v in items)
    if "vec" in ty:
        items = list(value)
        return struct.pack("<I", len(items)) + b"".join(encode_type(ty["vec"], v) for v in items)
    if "defined" in ty:
        name = ty["defined"]["name"] if isinstance(ty["defined"], dict) else ty["defined"]
        return _encode_defined(name, value)
    raise BorshError(f"unsupported IDL type {ty!r}")


def _encode_defined(name: str, value: Any) -> bytes:
    td = _TYPES.get(name)
    if td is None:
        raise BorshError(f"unknown defined type {name}")
    if td["kind"] == "struct":
        if not isinstance(value, dict):
            raise BorshError(f"{name} expects a dict, got {type(value).__name__}")
        out = []
        for f in td["fields"]:
            if f["name"] not in value:
                raise BorshError(f"{name}.{f['name']} is missing")
            out.append(encode_type(f["type"], value[f["name"]]))
        return b"".join(out)
    if td["kind"] == "enum":
        names = [_snake(v["name"]) for v in td["variants"]]
        key = _snake(value) if isinstance(value, str) else value
        if key not in names:
            raise BorshError(f"{name} has no variant {value!r} (expected one of {names})")
        if td["variants"][names.index(key)].get("fields"):
            raise BorshError(f"{name}::{value} carries data; only unit variants are supported")
        return bytes([names.index(key)])
    raise BorshError(f"unsupported kind {td['kind']} for {name}")


# --------------------------------------------------------------------------- decoding


def decode_type(ty: Any, data: bytes, offset: int = 0) -> tuple[Any, int]:
    """Decode IDL type ``ty`` from ``data`` at ``offset``. Returns ``(value, new_offset)``."""

    def take(n: int) -> bytes:
        nonlocal offset
        if offset + n > len(data):
            raise BorshError(f"unexpected end of data decoding {ty!r} at offset {offset}")
        chunk = data[offset : offset + n]
        offset += n
        return chunk

    if isinstance(ty, str):
        if ty in _INTS:
            size, signed = _INTS[ty]
            return int.from_bytes(take(size), "little", signed=signed), offset
        if ty == "bool":
            b = take(1)[0]
            if b > 1:
                raise BorshError(f"invalid bool byte {b}")
            return b == 1, offset
        if ty == "pubkey":
            return Pubkey.from_bytes(take(32)), offset
        if ty in ("string", "bytes"):
            (n,) = struct.unpack("<I", take(4))
            raw = take(n)
            return (raw.decode("utf-8") if ty == "string" else raw), offset
        raise BorshError(f"unsupported IDL type {ty!r}")
    if "option" in ty:
        tag = take(1)[0]
        if tag == 0:
            return None, offset
        if tag != 1:
            raise BorshError(f"invalid option tag {tag}")
        return decode_type(ty["option"], data, offset)
    if "array" in ty:
        inner, length = ty["array"]
        if inner == "u8":
            return bytes(take(length)), offset
        items = []
        for _ in range(length):
            v, offset = decode_type(inner, data, offset)
            items.append(v)
        return items, offset
    if "vec" in ty:
        (n,) = struct.unpack("<I", take(4))
        items = []
        for _ in range(n):
            v, offset = decode_type(ty["vec"], data, offset)
            items.append(v)
        return items, offset
    if "defined" in ty:
        name = ty["defined"]["name"] if isinstance(ty["defined"], dict) else ty["defined"]
        td = _TYPES.get(name)
        if td is None:
            raise BorshError(f"unknown defined type {name}")
        if td["kind"] == "struct":
            out: dict[str, Any] = {}
            for f in td["fields"]:
                out[f["name"]], offset = decode_type(f["type"], data, offset)
            return out, offset
        if td["kind"] == "enum":
            idx = take(1)[0]
            if idx >= len(td["variants"]):
                raise BorshError(f"invalid {name} variant index {idx}")
            if td["variants"][idx].get("fields"):
                raise BorshError(f"{name} variant carries data; only unit variants are supported")
            return _snake(td["variants"][idx]["name"]), offset
    raise BorshError(f"unsupported IDL type {ty!r}")


# --------------------------------------------------------------------------- accounts & instructions


def decode_account(name: str, data: bytes) -> dict[str, Any]:
    """Check the 8-byte discriminator of account type ``name`` and decode the rest."""
    disc = account_discriminator(name)
    if bytes(data[:8]) != disc:
        raise BorshError(f"account discriminator mismatch: not a {name}")
    value, _ = decode_type({"defined": {"name": name}}, bytes(data), 8)
    return value


def encode_account(name: str, value: dict[str, Any]) -> bytes:
    """Discriminator + Borsh body (no padding to the allocated size)."""
    return account_discriminator(name) + _encode_defined(name, value)


def encode_instruction_data(name: str, args: dict[str, Any]) -> bytes:
    """8-byte instruction discriminator followed by the Borsh-encoded args in IDL order."""
    ix = idl_instruction(name)
    out = [bytes(ix["discriminator"])]
    for a in ix["args"]:
        if a["name"] not in args:
            raise BorshError(f"{name}: missing argument {a['name']}")
        out.append(encode_type(a["type"], args[a["name"]]))
    extra = set(args) - {a["name"] for a in ix["args"]}
    if extra:
        raise BorshError(f"{name}: unexpected arguments {sorted(extra)}")
    return b"".join(out)
