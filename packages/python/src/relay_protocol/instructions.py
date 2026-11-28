"""Instruction builders for every RELAY Core instruction.

Data is the 8-byte Anchor discriminator followed by the Borsh-encoded args; account metas follow the
exact IDL order with the IDL's signer/writable flags. :func:`build_instruction` is the generic,
IDL-driven builder; the typed helpers below derive every PDA the same way the TypeScript SDK does.
Builders never sign or send anything.
"""

from __future__ import annotations

from collections.abc import Mapping

from solders.instruction import AccountMeta, Instruction
from solders.pubkey import Pubkey

from .constants import (
    ASSOCIATED_TOKEN_PROGRAM_ID,
    RELAY_PROGRAM_ID,
    SYSTEM_PROGRAM_ID,
    TOKEN_PROGRAM_ID,
    Ops,
)
from .encoding import ZERO_HASH, encode_label, encode_purpose
from .idl import encode_instruction_data, idl_instruction
from .pda import (
    find_agent_authorization,
    find_associated_token_address,
    find_execution_account,
    find_policy,
    find_record,
    find_request,
    find_vault,
    find_vault_token_account,
)

__all__ = [
    "accept_owner",
    "add_approved_program",
    "add_approved_recipient",
    "approve_request",
    "authorize_agent",
    "build_instruction",
    "close_transaction_record",
    "configure_circuit_breaker",
    "configure_policy",
    "create_associated_token_account_idempotent",
    "deny_request",
    "deposit",
    "execute_transfer",
    "initialize_execution_account",
    "propose_owner",
    "reactivate_execution_account",
    "register_asset",
    "remove_approved_program",
    "remove_approved_recipient",
    "renounce_agent",
    "request_transfer",
    "revoke_agent",
    "suspend_execution_account",
    "update_agent",
    "update_execution_account",
    "update_spending_limit",
    "withdraw",
]


def build_instruction(
    name: str,
    args: Mapping[str, object],
    accounts: Mapping[str, Pubkey],
    program_id: Pubkey = RELAY_PROGRAM_ID,
) -> Instruction:
    """Build any instruction from its IDL definition.

    ``args`` and ``accounts`` are keyed by IDL (snake_case) names. Accounts with a fixed address in the
    IDL (token, ATA and system programs) may be omitted.
    """
    ix = idl_instruction(name)
    metas: list[AccountMeta] = []
    known = set()
    for acc in ix["accounts"]:
        known.add(acc["name"])
        if acc["name"] in accounts:
            key = accounts[acc["name"]]
        elif "address" in acc:
            key = Pubkey.from_string(acc["address"])
        else:
            raise ValueError(f"{name}: missing account {acc['name']}")
        metas.append(AccountMeta(key, is_signer=bool(acc.get("signer")), is_writable=bool(acc.get("writable"))))
    extra = set(accounts) - known
    if extra:
        raise ValueError(f"{name}: unexpected accounts {sorted(extra)}")
    return Instruction(program_id, encode_instruction_data(name, dict(args)), metas)


def _bytes(v: bytes | bytearray | list[int], n: int, what: str) -> bytes:
    b = bytes(v)
    if len(b) != n:
        raise ValueError(f"{what} must be {n} bytes, got {len(b)}")
    return b


# --------------------------------------------------------------------------- owner: account lifecycle


def initialize_execution_account(
    creator: Pubkey,
    account_id: int = 0,
    guardian: Pubkey | None = None,
    program_id: Pubkey = RELAY_PROGRAM_ID,
) -> Instruction:
    return build_instruction(
        "initialize_execution_account",
        {"account_id": account_id, "guardian": guardian},
        {"creator": creator, "execution_account": find_execution_account(creator, account_id, program_id)},
        program_id,
    )


def update_execution_account(
    owner: Pubkey, execution_account: Pubkey, guardian: Pubkey | None, program_id: Pubkey = RELAY_PROGRAM_ID
) -> Instruction:
    """Set (or clear, with ``None``) the guardian."""
    return build_instruction(
        "update_execution_account",
        {"guardian": guardian},
        {"owner": owner, "execution_account": execution_account},
        program_id,
    )


def suspend_execution_account(
    authority: Pubkey, execution_account: Pubkey, program_id: Pubkey = RELAY_PROGRAM_ID
) -> Instruction:
    """Owner or guardian freezes the account."""
    return build_instruction(
        "suspend_execution_account", {}, {"authority": authority, "execution_account": execution_account}, program_id
    )


def reactivate_execution_account(
    owner: Pubkey, execution_account: Pubkey, program_id: Pubkey = RELAY_PROGRAM_ID
) -> Instruction:
    return build_instruction(
        "reactivate_execution_account", {}, {"owner": owner, "execution_account": execution_account}, program_id
    )


def propose_owner(
    owner: Pubkey, execution_account: Pubkey, new_owner: Pubkey, program_id: Pubkey = RELAY_PROGRAM_ID
) -> Instruction:
    return build_instruction(
        "propose_owner", {"new_owner": new_owner}, {"owner": owner, "execution_account": execution_account}, program_id
    )


def accept_owner(new_owner: Pubkey, execution_account: Pubkey, program_id: Pubkey = RELAY_PROGRAM_ID) -> Instruction:
    return build_instruction(
        "accept_owner", {}, {"new_owner": new_owner, "execution_account": execution_account}, program_id
    )


# --------------------------------------------------------------------------- owner: vaults


def register_asset(
    owner: Pubkey, execution_account: Pubkey, mint: Pubkey, program_id: Pubkey = RELAY_PROGRAM_ID
) -> Instruction:
    return build_instruction(
        "register_asset",
        {},
        {
            "owner": owner,
            "execution_account": execution_account,
            "mint": mint,
            "vault": find_vault(execution_account, mint, program_id),
            "vault_token_account": find_vault_token_account(execution_account, mint),
        },
        program_id,
    )


def deposit(
    depositor: Pubkey,
    execution_account: Pubkey,
    mint: Pubkey,
    amount: int,
    source: Pubkey | None = None,
    program_id: Pubkey = RELAY_PROGRAM_ID,
) -> Instruction:
    """Deposit ``amount`` base units from ``source`` (default: the depositor's ATA). Anyone may deposit."""
    return build_instruction(
        "deposit",
        {"amount": amount},
        {
            "depositor": depositor,
            "execution_account": execution_account,
            "vault": find_vault(execution_account, mint, program_id),
            "mint": mint,
            "vault_token_account": find_vault_token_account(execution_account, mint),
            "depositor_token_account": source or find_associated_token_address(depositor, mint),
        },
        program_id,
    )


def withdraw(
    owner: Pubkey,
    execution_account: Pubkey,
    mint: Pubkey,
    amount: int,
    destination: Pubkey | None = None,
    program_id: Pubkey = RELAY_PROGRAM_ID,
) -> Instruction:
    """Owner withdrawal to ``destination`` (default: the owner's ATA, which must exist)."""
    return build_instruction(
        "withdraw",
        {"amount": amount},
        {
            "owner": owner,
            "execution_account": execution_account,
            "vault": find_vault(execution_account, mint, program_id),
            "mint": mint,
            "vault_token_account": find_vault_token_account(execution_account, mint),
            "destination": destination or find_associated_token_address(owner, mint),
        },
        program_id,
    )


def configure_circuit_breaker(
    owner: Pubkey, execution_account: Pubkey, mint: Pubkey, limit: int, program_id: Pubkey = RELAY_PROGRAM_ID
) -> Instruction:
    """Account-wide per-mint spend limit per window (``0`` disables)."""
    return build_instruction(
        "configure_circuit_breaker",
        {"limit": limit},
        {"owner": owner, "execution_account": execution_account, "vault": find_vault(execution_account, mint, program_id)},
        program_id,
    )


# --------------------------------------------------------------------------- owner: agents & policies


def authorize_agent(
    owner: Pubkey,
    execution_account: Pubkey,
    agent: Pubkey,
    label: str = "agent",
    allowed_ops: int = Ops.TRANSFER,
    expires_at: int | None = None,
    program_id: Pubkey = RELAY_PROGRAM_ID,
) -> Instruction:
    return build_instruction(
        "authorize_agent",
        {"agent": agent, "label": encode_label(label), "allowed_ops": int(allowed_ops), "expires_at": expires_at},
        {
            "owner": owner,
            "execution_account": execution_account,
            "agent_authorization": find_agent_authorization(execution_account, agent, program_id),
        },
        program_id,
    )


def _configure_agent(name: str, args: dict, owner: Pubkey, execution_account: Pubkey, agent: Pubkey, program_id: Pubkey) -> Instruction:
    return build_instruction(
        name,
        args,
        {
            "owner": owner,
            "execution_account": execution_account,
            "agent_authorization": find_agent_authorization(execution_account, agent, program_id),
        },
        program_id,
    )


def update_agent(
    owner: Pubkey,
    execution_account: Pubkey,
    agent: Pubkey,
    allowed_ops: int,
    expires_at: int | None,
    program_id: Pubkey = RELAY_PROGRAM_ID,
) -> Instruction:
    return _configure_agent(
        "update_agent", {"allowed_ops": int(allowed_ops), "expires_at": expires_at}, owner, execution_account, agent, program_id
    )


def add_approved_recipient(
    owner: Pubkey, execution_account: Pubkey, agent: Pubkey, recipient: Pubkey, program_id: Pubkey = RELAY_PROGRAM_ID
) -> Instruction:
    return _configure_agent("add_approved_recipient", {"recipient": recipient}, owner, execution_account, agent, program_id)


def remove_approved_recipient(
    owner: Pubkey, execution_account: Pubkey, agent: Pubkey, recipient: Pubkey, program_id: Pubkey = RELAY_PROGRAM_ID
) -> Instruction:
    return _configure_agent("remove_approved_recipient", {"recipient": recipient}, owner, execution_account, agent, program_id)


def add_approved_program(
    owner: Pubkey,
    execution_account: Pubkey,
    agent: Pubkey,
    program: Pubkey = TOKEN_PROGRAM_ID,
    program_id: Pubkey = RELAY_PROGRAM_ID,
) -> Instruction:
    """v1 supports only the SPL Token program as a target."""
    return _configure_agent("add_approved_program", {"program": program}, owner, execution_account, agent, program_id)


def remove_approved_program(
    owner: Pubkey,
    execution_account: Pubkey,
    agent: Pubkey,
    program: Pubkey = TOKEN_PROGRAM_ID,
    program_id: Pubkey = RELAY_PROGRAM_ID,
) -> Instruction:
    return _configure_agent("remove_approved_program", {"program": program}, owner, execution_account, agent, program_id)


def configure_policy(
    owner: Pubkey,
    execution_account: Pubkey,
    agent: Pubkey,
    mint: Pubkey,
    max_per_tx: int,
    daily_limit: int,
    approval_limit: int = 0,
    program_id: Pubkey = RELAY_PROGRAM_ID,
) -> Instruction:
    """Create (or reset) the agent's spending policy for ``mint``. Amounts in base units."""
    auth = find_agent_authorization(execution_account, agent, program_id)
    return build_instruction(
        "configure_policy",
        {"max_per_tx": max_per_tx, "daily_limit": daily_limit, "approval_limit": approval_limit},
        {
            "owner": owner,
            "execution_account": execution_account,
            "agent_authorization": auth,
            "vault": find_vault(execution_account, mint, program_id),
            "mint": mint,
            "execution_policy": find_policy(auth, mint, program_id),
        },
        program_id,
    )


def update_spending_limit(
    owner: Pubkey,
    execution_account: Pubkey,
    agent: Pubkey,
    mint: Pubkey,
    max_per_tx: int,
    daily_limit: int,
    approval_limit: int = 0,
    program_id: Pubkey = RELAY_PROGRAM_ID,
) -> Instruction:
    auth = find_agent_authorization(execution_account, agent, program_id)
    return build_instruction(
        "update_spending_limit",
        {"max_per_tx": max_per_tx, "daily_limit": daily_limit, "approval_limit": approval_limit},
        {
            "owner": owner,
            "execution_account": execution_account,
            "agent_authorization": auth,
            "execution_policy": find_policy(auth, mint, program_id),
        },
        program_id,
    )


def revoke_agent(
    authority: Pubkey, execution_account: Pubkey, agent: Pubkey, program_id: Pubkey = RELAY_PROGRAM_ID
) -> Instruction:
    """Owner or guardian revokes an agent (terminal)."""
    return build_instruction(
        "revoke_agent",
        {},
        {
            "authority": authority,
            "execution_account": execution_account,
            "agent_authorization": find_agent_authorization(execution_account, agent, program_id),
        },
        program_id,
    )


def approve_request(
    owner: Pubkey,
    execution_account: Pubkey,
    agent_authorization: Pubkey,
    mint: Pubkey,
    destination: Pubkey,
    nonce: int,
    rent_payer: Pubkey,
    program_id: Pubkey = RELAY_PROGRAM_ID,
) -> Instruction:
    """Owner approves the escalated request at ``nonce``; tokens move now. Fields come from the request."""
    return build_instruction(
        "approve_request",
        {},
        {
            "owner": owner,
            "execution_account": execution_account,
            "agent_authorization": agent_authorization,
            "execution_policy": find_policy(agent_authorization, mint, program_id),
            "vault": find_vault(execution_account, mint, program_id),
            "mint": mint,
            "vault_token_account": find_vault_token_account(execution_account, mint),
            "destination": destination,
            "execution_request": find_request(agent_authorization, nonce, program_id),
            "transaction_record": find_record(agent_authorization, nonce, program_id),
            "rent_payer": rent_payer,
        },
        program_id,
    )


def deny_request(
    authority: Pubkey,
    execution_account: Pubkey,
    execution_request: Pubkey,
    rent_payer: Pubkey,
    program_id: Pubkey = RELAY_PROGRAM_ID,
) -> Instruction:
    """Owner or guardian denies (or cleans up an expired) request; rent returns to ``rent_payer``."""
    return build_instruction(
        "deny_request",
        {},
        {
            "authority": authority,
            "execution_account": execution_account,
            "execution_request": execution_request,
            "rent_payer": rent_payer,
        },
        program_id,
    )


def close_transaction_record(
    owner: Pubkey,
    execution_account: Pubkey,
    transaction_record: Pubkey,
    rent_payer: Pubkey,
    program_id: Pubkey = RELAY_PROGRAM_ID,
) -> Instruction:
    return build_instruction(
        "close_transaction_record",
        {},
        {
            "owner": owner,
            "execution_account": execution_account,
            "transaction_record": transaction_record,
            "rent_payer": rent_payer,
        },
        program_id,
    )


# --------------------------------------------------------------------------- agent


def _agent_accounts(
    agent: Pubkey, payer: Pubkey, execution_account: Pubkey, mint: Pubkey, destination: Pubkey, program_id: Pubkey
) -> dict[str, Pubkey]:
    auth = find_agent_authorization(execution_account, agent, program_id)
    return {
        "agent": agent,
        "payer": payer,
        "execution_account": execution_account,
        "agent_authorization": auth,
        "execution_policy": find_policy(auth, mint, program_id),
        "vault": find_vault(execution_account, mint, program_id),
        "mint": mint,
        "vault_token_account": find_vault_token_account(execution_account, mint),
        "destination": destination,
    }


def execute_transfer(
    agent: Pubkey,
    execution_account: Pubkey,
    mint: Pubkey,
    destination: Pubkey,
    amount: int,
    nonce: int,
    request_id: bytes,
    purpose: str | bytes,
    intent_hash: bytes = ZERO_HASH,
    payer: Pubkey | None = None,
    program_id: Pubkey = RELAY_PROGRAM_ID,
) -> Instruction:
    """Agent transfer of ``amount`` base units to the token account ``destination``.

    ``nonce`` must equal the agent's current ``next_nonce``; ``purpose`` is a string (encoded to 64
    bytes) or pre-encoded 64 bytes. ``payer`` (default: the agent) pays the record's rent.
    """
    accounts = _agent_accounts(agent, payer or agent, execution_account, mint, destination, program_id)
    accounts["transaction_record"] = find_record(accounts["agent_authorization"], nonce, program_id)
    return build_instruction(
        "execute_transfer",
        {
            "amount": amount,
            "nonce": nonce,
            "request_id": _bytes(request_id, 16, "request_id"),
            "purpose": encode_purpose(purpose) if isinstance(purpose, str) else _bytes(purpose, 64, "purpose"),
            "intent_hash": _bytes(intent_hash, 32, "intent_hash"),
        },
        accounts,
        program_id,
    )


def request_transfer(
    agent: Pubkey,
    execution_account: Pubkey,
    mint: Pubkey,
    destination: Pubkey,
    amount: int,
    nonce: int,
    request_id: bytes,
    purpose: str | bytes,
    intent_hash: bytes = ZERO_HASH,
    ttl_seconds: int = 86_400,
    payer: Pubkey | None = None,
    program_id: Pubkey = RELAY_PROGRAM_ID,
) -> Instruction:
    """Agent asks the owner to approve a transfer above its autonomous limit."""
    accounts = _agent_accounts(agent, payer or agent, execution_account, mint, destination, program_id)
    accounts["execution_request"] = find_request(accounts["agent_authorization"], nonce, program_id)
    return build_instruction(
        "request_transfer",
        {
            "amount": amount,
            "nonce": nonce,
            "request_id": _bytes(request_id, 16, "request_id"),
            "purpose": encode_purpose(purpose) if isinstance(purpose, str) else _bytes(purpose, 64, "purpose"),
            "intent_hash": _bytes(intent_hash, 32, "intent_hash"),
            "ttl_seconds": ttl_seconds,
        },
        accounts,
        program_id,
    )


def renounce_agent(agent: Pubkey, execution_account: Pubkey, program_id: Pubkey = RELAY_PROGRAM_ID) -> Instruction:
    """The agent revokes its own authorization."""
    return build_instruction(
        "renounce_agent",
        {},
        {"agent": agent, "agent_authorization": find_agent_authorization(execution_account, agent, program_id)},
        program_id,
    )


# --------------------------------------------------------------------------- SPL helpers


def create_associated_token_account_idempotent(payer: Pubkey, owner: Pubkey, mint: Pubkey) -> Instruction:
    """Create ``owner``'s ATA for ``mint`` if it does not exist (Associated Token program, ix 1)."""
    ata = find_associated_token_address(owner, mint)
    return Instruction(
        ASSOCIATED_TOKEN_PROGRAM_ID,
        bytes([1]),
        [
            AccountMeta(payer, is_signer=True, is_writable=True),
            AccountMeta(ata, is_signer=False, is_writable=True),
            AccountMeta(owner, is_signer=False, is_writable=False),
            AccountMeta(mint, is_signer=False, is_writable=False),
            AccountMeta(SYSTEM_PROGRAM_ID, is_signer=False, is_writable=False),
            AccountMeta(TOKEN_PROGRAM_ID, is_signer=False, is_writable=False),
        ],
    )
