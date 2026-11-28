"""Protocol constants. Mirrors ``programs/relay-core/src/constants.rs`` and the TS SDK."""

from __future__ import annotations

from enum import IntEnum, IntFlag
from typing import Literal

from solders.pubkey import Pubkey

from .idl import IDL

#: RELAY Core program address (Devnet), read from the bundled IDL.
RELAY_PROGRAM_ID: Pubkey = Pubkey.from_string(IDL["address"])

#: SPL Token, Associated Token Account and System program addresses.
TOKEN_PROGRAM_ID = Pubkey.from_string("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA")
ASSOCIATED_TOKEN_PROGRAM_ID = Pubkey.from_string("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL")
SYSTEM_PROGRAM_ID = Pubkey.from_string("11111111111111111111111111111111")

# PDA seeds
EXECUTION_ACCOUNT_SEED = b"execution_account"
VAULT_SEED = b"vault"
AGENT_SEED = b"agent"
POLICY_SEED = b"policy"
RECORD_SEED = b"record"
REQUEST_SEED = b"request"


class Ops(IntFlag):
    """Operation bits for ``allowed_ops`` (mirrors ``relay_policies::ops``)."""

    TRANSFER = 1 << 0
    ALL_SUPPORTED = 1 << 0


class Outcome(IntEnum):
    """``TransactionRecord.outcome`` values."""

    EXECUTED = 0
    BLOCKED_BY_BREAKER = 1
    APPROVED_BY_OWNER = 2


OutcomeName = Literal["executed", "blocked_by_breaker", "approved_by_owner"]


def outcome_name(code: int) -> OutcomeName:
    """``0 -> "executed"``, ``1 -> "blocked_by_breaker"``, ``2 -> "approved_by_owner"``."""
    try:
        return Outcome(code).name.lower()  # type: ignore[return-value]
    except ValueError:
        raise ValueError(f"unknown outcome {code}") from None


#: ``TransactionRecord.operation`` for SPL transfers.
OPERATION_TRANSFER = 1
#: Layout version written into every account.
ACCOUNT_VERSION = 1
MAX_APPROVED_PROGRAMS = 8
MAX_APPROVED_RECIPIENTS = 16
#: Bytes in the UTF-8, zero-padded purpose field.
PURPOSE_LEN = 64
#: Bytes in the agent label field.
LABEL_LEN = 32
#: Spending window (24h).
WINDOW_SECONDS = 86_400
MIN_REQUEST_TTL = 60
MAX_REQUEST_TTL = 7 * 86_400

#: Byte offset of ``execution_account`` in Vault/Agent/Policy/Record/Request accounts.
EXECUTION_ACCOUNT_FIELD_OFFSET = 8 + 1 + 1
#: Byte offset of ``owner`` in ExecutionAccount.
OWNER_FIELD_OFFSET = 8 + 1 + 1 + 32 + 8

Cluster = Literal["devnet", "mainnet-beta", "testnet", "localnet"]

CLUSTER_URLS: dict[str, str] = {
    "devnet": "https://api.devnet.solana.com",
    "mainnet-beta": "https://api.mainnet-beta.solana.com",
    "testnet": "https://api.testnet.solana.com",
    "localnet": "http://127.0.0.1:8899",
}


def _cluster_query(cluster: str) -> str:
    if cluster == "mainnet-beta":
        return ""
    return f"?cluster={'custom' if cluster == 'localnet' else cluster}"


def explorer_tx(signature: str, cluster: str = "devnet") -> str:
    return f"https://explorer.solana.com/tx/{signature}{_cluster_query(cluster)}"


def explorer_address(address: Pubkey | str, cluster: str = "devnet") -> str:
    return f"https://explorer.solana.com/address/{address}{_cluster_query(cluster)}"
