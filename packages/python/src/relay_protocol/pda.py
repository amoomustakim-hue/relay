"""Program-derived addresses. Mirrors ``packages/sdk/src/pda.ts``."""

from __future__ import annotations

from solders.pubkey import Pubkey

from .constants import (
    AGENT_SEED,
    ASSOCIATED_TOKEN_PROGRAM_ID,
    EXECUTION_ACCOUNT_SEED,
    POLICY_SEED,
    RECORD_SEED,
    RELAY_PROGRAM_ID,
    REQUEST_SEED,
    TOKEN_PROGRAM_ID,
    VAULT_SEED,
)

__all__ = [
    "find_agent_authorization",
    "find_associated_token_address",
    "find_execution_account",
    "find_policy",
    "find_record",
    "find_request",
    "find_vault",
    "find_vault_token_account",
]


def _u64le(n: int) -> bytes:
    return int(n).to_bytes(8, "little", signed=False)


def find_execution_account(creator: Pubkey, account_id: int = 0, program_id: Pubkey = RELAY_PROGRAM_ID) -> Pubkey:
    """``["execution_account", creator, account_id_le]``"""
    return Pubkey.find_program_address([EXECUTION_ACCOUNT_SEED, bytes(creator), _u64le(account_id)], program_id)[0]


def find_vault(execution_account: Pubkey, mint: Pubkey, program_id: Pubkey = RELAY_PROGRAM_ID) -> Pubkey:
    """``["vault", execution_account, mint]``"""
    return Pubkey.find_program_address([VAULT_SEED, bytes(execution_account), bytes(mint)], program_id)[0]


def find_associated_token_address(
    owner: Pubkey, mint: Pubkey, token_program_id: Pubkey = TOKEN_PROGRAM_ID
) -> Pubkey:
    """Associated token account of ``owner`` for ``mint`` (off-curve owners such as PDAs allowed)."""
    return Pubkey.find_program_address(
        [bytes(owner), bytes(token_program_id), bytes(mint)], ASSOCIATED_TOKEN_PROGRAM_ID
    )[0]


def find_vault_token_account(execution_account: Pubkey, mint: Pubkey) -> Pubkey:
    """The vault's token account: ATA of (Execution Account PDA, mint)."""
    return find_associated_token_address(execution_account, mint)


def find_agent_authorization(execution_account: Pubkey, agent: Pubkey, program_id: Pubkey = RELAY_PROGRAM_ID) -> Pubkey:
    """``["agent", execution_account, agent]``"""
    return Pubkey.find_program_address([AGENT_SEED, bytes(execution_account), bytes(agent)], program_id)[0]


def find_policy(agent_authorization: Pubkey, mint: Pubkey, program_id: Pubkey = RELAY_PROGRAM_ID) -> Pubkey:
    """``["policy", agent_authorization, mint]``"""
    return Pubkey.find_program_address([POLICY_SEED, bytes(agent_authorization), bytes(mint)], program_id)[0]


def find_record(agent_authorization: Pubkey, nonce: int, program_id: Pubkey = RELAY_PROGRAM_ID) -> Pubkey:
    """``["record", agent_authorization, nonce_le]``"""
    return Pubkey.find_program_address([RECORD_SEED, bytes(agent_authorization), _u64le(nonce)], program_id)[0]


def find_request(agent_authorization: Pubkey, nonce: int, program_id: Pubkey = RELAY_PROGRAM_ID) -> Pubkey:
    """``["request", agent_authorization, nonce_le]``"""
    return Pubkey.find_program_address([REQUEST_SEED, bytes(agent_authorization), _u64le(nonce)], program_id)[0]
