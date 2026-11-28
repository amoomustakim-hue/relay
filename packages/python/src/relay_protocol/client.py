"""Async RELAY client built on ``solana.rpc.async_api.AsyncClient``. Mirrors ``packages/sdk/src/client.ts``.

Construct one per signer: the owner's keypair for configuration, or an agent's keypair for execution.
A client without a signer can still read. The signer is also the fee payer.
"""

from __future__ import annotations

import asyncio
import time
from collections.abc import Sequence
from dataclasses import dataclass, field
from typing import Any, TypeVar

from solana.rpc.async_api import AsyncClient
from solana.rpc.core import RPCException
from solana.rpc.models import MemcmpOpts, TxOpts
from solders.instruction import Instruction
from solders.keypair import Keypair
from solders.message import Message
from solders.pubkey import Pubkey
from solders.signature import Signature
from solders.transaction import VersionedTransaction

from . import instructions as ix
from .accounts import (
    AgentAuthorization,
    ExecutionAccount,
    ExecutionPolicy,
    ExecutionRequest,
    RelayAccount,
    TransactionRecord,
    VaultAccount,
)
from .constants import (
    CLUSTER_URLS,
    EXECUTION_ACCOUNT_FIELD_OFFSET,
    MAX_REQUEST_TTL,
    MIN_REQUEST_TTL,
    OWNER_FIELD_OFFSET,
    RELAY_PROGRAM_ID,
    TOKEN_PROGRAM_ID,
    Ops,
    explorer_tx,
)
from .encoding import ZERO_HASH, new_request_id
from .errors import RelayError, RelayErrorInfo, decode_relay_error
from .pda import (
    find_agent_authorization,
    find_associated_token_address,
    find_execution_account,
    find_policy,
    find_record,
    find_request,
    find_vault,
)
from .policy import SpendLimits, SpendState, authorize_spend, breaker_would_trip, has_op, is_expired, remaining_allowance

__all__ = ["ExecutionResult", "PreflightResult", "RelayClient", "RequestResult", "TxResult"]

A = TypeVar("A", bound=RelayAccount)

_COMMITMENT_RANK = {"processed": 0, "confirmed": 1, "finalized": 2}


@dataclass
class TxResult:
    #: True only when the transaction landed and succeeded.
    ok: bool
    #: True if the transaction landed on-chain (it may still have failed).
    landed: bool
    signature: str | None = None
    error: RelayErrorInfo | None = None
    logs: list[str] = field(default_factory=list)
    explorer_url: str | None = None
    #: Address created or affected by the call (Execution Account, agent authorization, record), if any.
    address: Pubkey | None = None


@dataclass
class ExecutionResult(TxResult):
    #: executed | blocked_by_breaker on success; "rejected" if the program refused it.
    outcome: str = "rejected"
    nonce: int = 0
    record: Pubkey | None = None
    request_id: str = ""


@dataclass
class RequestResult(TxResult):
    nonce: int = 0
    request: Pubkey | None = None
    request_id: str = ""


@dataclass
class PreflightResult:
    ok: bool
    #: Largest amount the agent could move right now without escalation.
    remaining_allowance: int
    #: True if this transfer would trip the account-wide circuit breaker.
    would_trip_breaker: bool
    #: True if the amount is above the autonomous limit but within the approval limit.
    can_escalate: bool
    #: Name of the RelayError the program WOULD return, if any.
    reason: str | None = None


_B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"


def _b58(data: bytes) -> str:
    """Base58-encode arbitrary bytes (used for memcmp filters on discriminators)."""
    n = int.from_bytes(data, "big")
    out = ""
    while n:
        n, r = divmod(n, 58)
        out = _B58[r] + out
    pad = len(data) - len(data.lstrip(bytes(1)))
    return "1" * pad + out


def _as_pubkey(v: Pubkey | str) -> Pubkey:
    return v if isinstance(v, Pubkey) else Pubkey.from_string(v)


class RelayClient:
    """Typed async helpers for RELAY Core."""

    def __init__(
        self,
        connection: AsyncClient,
        signer: Keypair | None = None,
        *,
        commitment: str = "confirmed",
        cluster: str = "devnet",
        program_id: Pubkey = RELAY_PROGRAM_ID,
    ) -> None:
        if commitment not in _COMMITMENT_RANK:
            raise ValueError(f"unsupported commitment {commitment!r}")
        self.connection = connection
        self.signer = signer
        self.commitment = commitment
        self.cluster = cluster
        self.program_id = program_id

    @classmethod
    def connect(
        cls, endpoint: str = "devnet", signer: Keypair | None = None, *, commitment: str = "confirmed", **kwargs: Any
    ) -> RelayClient:
        """Create a client for a cluster name (``"devnet"``) or an RPC URL."""
        url = CLUSTER_URLS.get(endpoint, endpoint)
        cluster = endpoint if endpoint in CLUSTER_URLS else kwargs.pop("cluster", "devnet")
        return cls(AsyncClient(url, commitment=commitment), signer, commitment=commitment, cluster=cluster, **kwargs)

    async def close(self) -> None:
        await self.connection.close()

    async def __aenter__(self) -> RelayClient:
        return self

    async def __aexit__(self, *exc: object) -> None:
        await self.close()

    @property
    def pubkey(self) -> Pubkey:
        if self.signer is None:
            raise ValueError("this RelayClient has no signer")
        return self.signer.pubkey()

    # ------------------------------------------------------------------ transaction plumbing

    async def send(
        self,
        instructions: Sequence[Instruction],
        *,
        skip_preflight: bool = False,
        extra_signers: Sequence[Keypair] = (),
        timeout: float = 90.0,
    ) -> TxResult:
        """Sign with the client signer (fee payer) + ``extra_signers``, send, confirm and decode errors."""
        payer = self.pubkey
        bh = (await self.connection.get_latest_blockhash(self.commitment)).value
        msg = Message.new_with_blockhash(list(instructions), payer, bh.blockhash)
        tx = VersionedTransaction(msg, [self.signer, *extra_signers])

        try:
            resp = await self.connection.send_raw_transaction(
                bytes(tx),
                TxOpts(
                    skip_confirmation=True,
                    skip_preflight=skip_preflight,
                    preflight_commitment=self.commitment,
                    max_retries=5,
                ),
            )
        except RPCException as e:
            # Rejected during simulation: never reached the chain.
            payload = e.args[0] if e.args else None
            sim = getattr(payload, "data", None)
            logs = list(getattr(sim, "logs", None) or [])
            err = getattr(sim, "err", None) or getattr(payload, "message", None) or e
            return TxResult(ok=False, landed=False, error=decode_relay_error(err, logs), logs=logs)
        signature: Signature = resp.value
        sig = str(signature)

        status = await self._await_status(signature, bh.last_valid_block_height, timeout)
        if status is None:
            return TxResult(
                ok=False,
                landed=False,
                signature=sig,
                error=RelayErrorInfo("TransactionNotConfirmed", "blockhash expired or confirmation timed out", "solana"),
            )
        url = explorer_tx(sig, self.cluster)
        if status.err is None:
            return TxResult(ok=True, landed=True, signature=sig, explorer_url=url)
        logs = await self._fetch_logs(signature)
        return TxResult(
            ok=False, landed=True, signature=sig, explorer_url=url, error=decode_relay_error(status.err, logs), logs=logs
        )

    async def _await_status(self, signature: Signature, last_valid_block_height: int, timeout: float) -> Any:
        want = _COMMITMENT_RANK[self.commitment]
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            st = (await self.connection.get_signature_statuses([signature])).value[0]
            if st is not None and st.confirmation_status is not None and int(st.confirmation_status) >= want:
                return st
            height = (await self.connection.get_block_height(self.commitment)).value
            if height > last_valid_block_height:
                st = (await self.connection.get_signature_statuses([signature])).value[0]
                ok = st is not None and st.confirmation_status is not None and int(st.confirmation_status) >= want
                return st if ok else None
            await asyncio.sleep(0.5)
        return None

    async def _fetch_logs(self, signature: Signature) -> list[str]:
        try:
            tx = await self.connection.get_transaction(
                signature, commitment="confirmed", max_supported_transaction_version=0
            )
            meta = tx.value.transaction.meta if tx.value else None
            return list(meta.log_messages or []) if meta else []
        except Exception:  # noqa: BLE001 - logs are best-effort
            return []

    async def _send_or_raise(self, instructions: Sequence[Instruction], **kwargs: Any) -> TxResult:
        res = await self.send(instructions, **kwargs)
        if not res.ok:
            assert res.error is not None
            raise RelayError(res.error, res.signature, res.logs)
        return res

    # ------------------------------------------------------------------ owner: account lifecycle

    async def create_execution_account(self, account_id: int = 0, guardian: Pubkey | None = None) -> TxResult:
        address = find_execution_account(self.pubkey, account_id, self.program_id)
        res = await self._send_or_raise(
            [ix.initialize_execution_account(self.pubkey, account_id, guardian, self.program_id)]
        )
        res.address = address
        return res

    async def set_guardian(self, execution_account: Pubkey, guardian: Pubkey | None) -> TxResult:
        return await self._send_or_raise(
            [ix.update_execution_account(self.pubkey, execution_account, guardian, self.program_id)]
        )

    async def suspend(self, execution_account: Pubkey) -> TxResult:
        """Owner or guardian."""
        return await self._send_or_raise([ix.suspend_execution_account(self.pubkey, execution_account, self.program_id)])

    async def reactivate(self, execution_account: Pubkey) -> TxResult:
        return await self._send_or_raise(
            [ix.reactivate_execution_account(self.pubkey, execution_account, self.program_id)]
        )

    async def propose_owner(self, execution_account: Pubkey, new_owner: Pubkey) -> TxResult:
        return await self._send_or_raise([ix.propose_owner(self.pubkey, execution_account, new_owner, self.program_id)])

    async def accept_owner(self, execution_account: Pubkey) -> TxResult:
        return await self._send_or_raise([ix.accept_owner(self.pubkey, execution_account, self.program_id)])

    # ------------------------------------------------------------------ owner: vaults

    async def register_asset(self, execution_account: Pubkey, mint: Pubkey) -> TxResult:
        res = await self._send_or_raise([ix.register_asset(self.pubkey, execution_account, mint, self.program_id)])
        res.address = find_vault(execution_account, mint, self.program_id)
        return res

    async def deposit(self, execution_account: Pubkey, mint: Pubkey, amount: int, source: Pubkey | None = None) -> TxResult:
        """Deposit base units from the signer's ATA (or ``source``). Anyone may deposit."""
        return await self._send_or_raise(
            [ix.deposit(self.pubkey, execution_account, mint, amount, source, self.program_id)]
        )

    async def withdraw(
        self, execution_account: Pubkey, mint: Pubkey, amount: int, destination: Pubkey | None = None
    ) -> TxResult:
        """Owner withdrawal to ``destination`` (default: the owner's ATA, created if needed)."""
        ixs = []
        if destination is None:
            ixs.append(ix.create_associated_token_account_idempotent(self.pubkey, self.pubkey, mint))
        ixs.append(ix.withdraw(self.pubkey, execution_account, mint, amount, destination, self.program_id))
        return await self._send_or_raise(ixs)

    async def configure_circuit_breaker(self, execution_account: Pubkey, mint: Pubkey, limit: int) -> TxResult:
        return await self._send_or_raise(
            [ix.configure_circuit_breaker(self.pubkey, execution_account, mint, limit, self.program_id)]
        )

    # ------------------------------------------------------------------ owner: agents & policies

    async def authorize_agent(
        self,
        execution_account: Pubkey,
        agent: Pubkey,
        label: str = "agent",
        allowed_ops: int = Ops.TRANSFER,
        expires_at: int | None = None,
    ) -> TxResult:
        res = await self._send_or_raise(
            [ix.authorize_agent(self.pubkey, execution_account, agent, label, allowed_ops, expires_at, self.program_id)]
        )
        res.address = find_agent_authorization(execution_account, agent, self.program_id)
        return res

    async def update_agent(
        self, execution_account: Pubkey, agent: Pubkey, allowed_ops: int, expires_at: int | None
    ) -> TxResult:
        return await self._send_or_raise(
            [ix.update_agent(self.pubkey, execution_account, agent, allowed_ops, expires_at, self.program_id)]
        )

    async def add_approved_recipient(self, execution_account: Pubkey, agent: Pubkey, recipient: Pubkey) -> TxResult:
        return await self._send_or_raise(
            [ix.add_approved_recipient(self.pubkey, execution_account, agent, recipient, self.program_id)]
        )

    async def remove_approved_recipient(self, execution_account: Pubkey, agent: Pubkey, recipient: Pubkey) -> TxResult:
        return await self._send_or_raise(
            [ix.remove_approved_recipient(self.pubkey, execution_account, agent, recipient, self.program_id)]
        )

    async def add_approved_program(
        self, execution_account: Pubkey, agent: Pubkey, program: Pubkey = TOKEN_PROGRAM_ID
    ) -> TxResult:
        return await self._send_or_raise(
            [ix.add_approved_program(self.pubkey, execution_account, agent, program, self.program_id)]
        )

    async def remove_approved_program(
        self, execution_account: Pubkey, agent: Pubkey, program: Pubkey = TOKEN_PROGRAM_ID
    ) -> TxResult:
        return await self._send_or_raise(
            [ix.remove_approved_program(self.pubkey, execution_account, agent, program, self.program_id)]
        )

    async def configure_policy(
        self,
        execution_account: Pubkey,
        agent: Pubkey,
        mint: Pubkey,
        max_per_tx: int,
        daily_limit: int,
        approval_limit: int = 0,
    ) -> TxResult:
        res = await self._send_or_raise(
            [
                ix.configure_policy(
                    self.pubkey, execution_account, agent, mint, max_per_tx, daily_limit, approval_limit, self.program_id
                )
            ]
        )
        res.address = find_policy(find_agent_authorization(execution_account, agent, self.program_id), mint, self.program_id)
        return res

    async def update_spending_limit(
        self,
        execution_account: Pubkey,
        agent: Pubkey,
        mint: Pubkey,
        max_per_tx: int,
        daily_limit: int,
        approval_limit: int = 0,
    ) -> TxResult:
        return await self._send_or_raise(
            [
                ix.update_spending_limit(
                    self.pubkey, execution_account, agent, mint, max_per_tx, daily_limit, approval_limit, self.program_id
                )
            ]
        )

    async def revoke_agent(self, execution_account: Pubkey, agent: Pubkey) -> TxResult:
        """Owner or guardian."""
        return await self._send_or_raise([ix.revoke_agent(self.pubkey, execution_account, agent, self.program_id)])

    async def approve_request(self, request: Pubkey) -> TxResult:
        """Owner approves an escalated request: tokens move now. ``address`` is the new record."""
        req = await self.fetch_request(request)
        res = await self._send_or_raise(
            [
                ix.approve_request(
                    self.pubkey,
                    req.execution_account,
                    req.agent_authorization,
                    req.mint,
                    req.destination,
                    req.nonce,
                    req.rent_payer,
                    self.program_id,
                )
            ]
        )
        res.address = find_record(req.agent_authorization, req.nonce, self.program_id)
        return res

    async def deny_request(self, request: Pubkey) -> TxResult:
        """Owner or guardian denies (or cleans up an expired) request."""
        req = await self.fetch_request(request)
        return await self._send_or_raise(
            [ix.deny_request(self.pubkey, req.execution_account, request, req.rent_payer, self.program_id)]
        )

    async def close_transaction_record(self, record: Pubkey) -> TxResult:
        rec = await self.fetch_record(record)
        return await self._send_or_raise(
            [ix.close_transaction_record(self.pubkey, rec.execution_account, record, rec.rent_payer, self.program_id)]
        )

    # ------------------------------------------------------------------ agent: execution

    async def _agent_context(
        self, execution_account: Pubkey, mint: Pubkey, recipient: Pubkey, destination: Pubkey | None
    ) -> tuple[Pubkey, int, Pubkey]:
        auth_addr = find_agent_authorization(execution_account, self.pubkey, self.program_id)
        auth = await self._fetch_nullable(AgentAuthorization, auth_addr)
        nonce = auth.next_nonce if auth else 0
        return auth_addr, nonce, destination or find_associated_token_address(recipient, mint)

    async def execute_transfer(
        self,
        execution_account: Pubkey,
        mint: Pubkey,
        recipient: Pubkey,
        amount: int,
        purpose: str,
        *,
        intent_hash: bytes = ZERO_HASH,
        destination: Pubkey | None = None,
        create_recipient_ata: bool = True,
        skip_preflight: bool = False,
    ) -> ExecutionResult:
        """Agent transfers ``amount`` base units of ``mint`` to ``recipient``'s token account.

        Never raises on program rejection: inspect ``ok`` / ``landed`` / ``error`` / ``outcome``.
        """
        auth, nonce, dest = await self._agent_context(execution_account, mint, recipient, destination)
        rid, rid_bytes = new_request_id()
        record = find_record(auth, nonce, self.program_id)
        ixs = []
        if destination is None and create_recipient_ata:
            ixs.append(ix.create_associated_token_account_idempotent(self.pubkey, recipient, mint))
        ixs.append(
            ix.execute_transfer(
                self.pubkey, execution_account, mint, dest, amount, nonce, rid_bytes, purpose, intent_hash,
                payer=self.pubkey, program_id=self.program_id,
            )
        )
        res = await self.send(ixs, skip_preflight=skip_preflight)
        out = ExecutionResult(**vars(res), nonce=nonce, request_id=rid)
        if res.ok:
            rec = await self.fetch_record(record)
            out.outcome, out.record, out.address = rec.outcome, record, record
        return out

    async def request_transfer(
        self,
        execution_account: Pubkey,
        mint: Pubkey,
        recipient: Pubkey,
        amount: int,
        purpose: str,
        *,
        intent_hash: bytes = ZERO_HASH,
        ttl_seconds: int = 86_400,
        destination: Pubkey | None = None,
        create_recipient_ata: bool = True,
        skip_preflight: bool = False,
    ) -> RequestResult:
        """Agent asks the owner to approve a transfer above its autonomous limit."""
        if not MIN_REQUEST_TTL <= ttl_seconds <= MAX_REQUEST_TTL:
            raise ValueError(f"ttl_seconds must be between {MIN_REQUEST_TTL} and {MAX_REQUEST_TTL}")
        auth, nonce, dest = await self._agent_context(execution_account, mint, recipient, destination)
        rid, rid_bytes = new_request_id()
        request = find_request(auth, nonce, self.program_id)
        ixs = []
        if destination is None and create_recipient_ata:
            ixs.append(ix.create_associated_token_account_idempotent(self.pubkey, recipient, mint))
        ixs.append(
            ix.request_transfer(
                self.pubkey, execution_account, mint, dest, amount, nonce, rid_bytes, purpose, intent_hash,
                ttl_seconds, payer=self.pubkey, program_id=self.program_id,
            )
        )
        res = await self.send(ixs, skip_preflight=skip_preflight)
        out = RequestResult(**vars(res), nonce=nonce, request_id=rid)
        if res.ok:
            out.request = out.address = request
        return out

    async def renounce(self, execution_account: Pubkey, *, skip_preflight: bool = False) -> TxResult:
        """The agent revokes its own authorization (e.g. after detecting a compromise)."""
        return await self.send([ix.renounce_agent(self.pubkey, execution_account, self.program_id)], skip_preflight=skip_preflight)

    # ------------------------------------------------------------------ reads

    async def _fetch_nullable(self, cls: type[A], address: Pubkey) -> A | None:
        resp = await self.connection.get_account_info(address, self.commitment, encoding="base64")
        if resp.value is None:
            return None
        if resp.value.owner != self.program_id:
            raise ValueError(f"{address} is not owned by the RELAY program")
        return cls.decode(bytes(resp.value.data), address)

    async def _fetch(self, cls: type[A], address: Pubkey | str) -> A:
        address = _as_pubkey(address)
        acc = await self._fetch_nullable(cls, address)
        if acc is None:
            raise LookupError(f"{cls.IDL_NAME} {address} does not exist")
        return acc

    async def _all(self, cls: type[A], offset: int, key: Pubkey) -> list[A]:
        filters = [
            MemcmpOpts(offset=0, bytes=_b58(cls.discriminator())),
            MemcmpOpts(offset=offset, bytes=str(key)),
        ]
        resp = await self.connection.get_program_accounts(
            self.program_id, self.commitment, encoding="base64", filters=filters
        )
        return [cls.decode(bytes(a.account.data), a.pubkey) for a in resp.value]

    async def token_balance(self, token_account: Pubkey) -> int:
        return int((await self.connection.get_token_account_balance(token_account, self.commitment)).value.amount)

    async def fetch_execution_account(self, address: Pubkey | str) -> ExecutionAccount:
        return await self._fetch(ExecutionAccount, address)

    async def list_execution_accounts(self, owner: Pubkey) -> list[ExecutionAccount]:
        """All Execution Accounts currently owned by ``owner``."""
        return await self._all(ExecutionAccount, OWNER_FIELD_OFFSET, owner)

    async def fetch_vault(self, execution_account: Pubkey, mint: Pubkey) -> VaultAccount:
        v = await self._fetch(VaultAccount, find_vault(execution_account, mint, self.program_id))
        v.balance = await self.token_balance(v.token_account)
        return v

    async def list_vaults(self, execution_account: Pubkey) -> list[VaultAccount]:
        vaults = await self._all(VaultAccount, EXECUTION_ACCOUNT_FIELD_OFFSET, execution_account)
        balances = await asyncio.gather(*(self.token_balance(v.token_account) for v in vaults))
        for v, b in zip(vaults, balances):
            v.balance = b
        return vaults

    async def fetch_agent(self, execution_account: Pubkey, agent: Pubkey) -> AgentAuthorization:
        return await self._fetch(AgentAuthorization, find_agent_authorization(execution_account, agent, self.program_id))

    async def list_agents(self, execution_account: Pubkey) -> list[AgentAuthorization]:
        return await self._all(AgentAuthorization, EXECUTION_ACCOUNT_FIELD_OFFSET, execution_account)

    async def fetch_policy(self, execution_account: Pubkey, agent: Pubkey, mint: Pubkey) -> ExecutionPolicy:
        auth = find_agent_authorization(execution_account, agent, self.program_id)
        return await self._fetch(ExecutionPolicy, find_policy(auth, mint, self.program_id))

    async def list_policies(self, execution_account: Pubkey) -> list[ExecutionPolicy]:
        return await self._all(ExecutionPolicy, EXECUTION_ACCOUNT_FIELD_OFFSET, execution_account)

    async def fetch_record(self, address: Pubkey | str) -> TransactionRecord:
        return await self._fetch(TransactionRecord, address)

    async def list_records(self, execution_account: Pubkey) -> list[TransactionRecord]:
        """On-chain records for an account, newest first. (Rejected attempts are not stored on-chain.)"""
        recs = await self._all(TransactionRecord, EXECUTION_ACCOUNT_FIELD_OFFSET, execution_account)
        return sorted(recs, key=lambda r: (r.timestamp, r.nonce), reverse=True)

    async def fetch_request(self, address: Pubkey | str) -> ExecutionRequest:
        return await self._fetch(ExecutionRequest, address)

    async def list_requests(self, execution_account: Pubkey) -> list[ExecutionRequest]:
        reqs = await self._all(ExecutionRequest, EXECUTION_ACCOUNT_FIELD_OFFSET, execution_account)
        return sorted(reqs, key=lambda r: r.created_at, reverse=True)

    # ------------------------------------------------------------------ advisory preflight

    async def preflight_transfer(
        self,
        execution_account: Pubkey,
        mint: Pubkey,
        recipient: Pubkey,
        amount: int,
        *,
        agent: Pubkey | None = None,
        now: int | None = None,
    ) -> PreflightResult:
        """ADVISORY check of what the program would decide for a transfer by ``agent`` (default: signer).

        Never a substitute for on-chain enforcement.
        """
        agent = agent or self.pubkey
        now = int(time.time()) if now is None else now
        ea, auth, policy, vault = await asyncio.gather(
            self.fetch_execution_account(execution_account),
            self.fetch_agent(execution_account, agent),
            self.fetch_policy(execution_account, agent, mint),
            self.fetch_vault(execution_account, mint),
        )
        limits = SpendLimits(policy.max_per_tx, policy.daily_limit)
        state = SpendState(policy.window_start, policy.spent_in_window)
        base = dict(
            remaining_allowance=remaining_allowance(limits, state, now),
            would_trip_breaker=breaker_would_trip(
                vault.breaker_limit, SpendState(vault.breaker_window_start, vault.breaker_spent), now, amount
            ),
            can_escalate=policy.approval_limit > 0 and policy.max_per_tx < amount <= policy.approval_limit,
        )

        def fail(reason: str) -> PreflightResult:
            return PreflightResult(ok=False, reason=reason, **base)

        if ea.status != "active":
            return fail("AccountSuspended")
        if auth.status != "active":
            return fail("AgentRevoked")
        if is_expired(auth.expires_at, now):
            return fail("AgentExpired")
        if not has_op(auth.allowed_ops):
            return fail("OperationNotPermitted")
        if TOKEN_PROGRAM_ID not in auth.approved_programs:
            return fail("ProgramNotApproved")
        if recipient not in auth.approved_recipients:
            return fail("RecipientNotApproved")
        d = authorize_spend(limits, state, now, amount)
        if not d.ok:
            return fail(d.reason or "Rejected")
        if (vault.balance or 0) < amount:
            return fail("InsufficientVaultBalance")
        return PreflightResult(ok=True, **base)
