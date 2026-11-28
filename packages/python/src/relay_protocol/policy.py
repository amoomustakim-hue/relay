"""Python mirror of ``modules/relay-policies`` for ADVISORY checks (see ``packages/sdk/src/policy.ts``).

The on-chain program is the only authority. These functions exist so agents and dashboards can
explain a decision before (or instead of) sending a transaction that would be rejected.
"""

from __future__ import annotations

from dataclasses import dataclass

from .constants import WINDOW_SECONDS, Ops

__all__ = [
    "SpendDecision",
    "SpendLimits",
    "SpendState",
    "authorize_spend",
    "breaker_would_trip",
    "current_window",
    "has_op",
    "is_expired",
    "remaining_allowance",
]


@dataclass(frozen=True)
class SpendLimits:
    max_per_tx: int
    daily_limit: int


@dataclass(frozen=True)
class SpendState:
    window_start: int
    spent_in_window: int


@dataclass(frozen=True)
class SpendDecision:
    ok: bool
    #: ZeroAmount | ExceedsPerTransactionLimit | ExceedsDailyLimit | InvalidLimits (when not ok).
    reason: str | None = None
    next: SpendState | None = None


def current_window(state: SpendState, now: int) -> SpendState:
    """Roll the window over if ``WINDOW_SECONDS`` have elapsed since it started."""
    return SpendState(now, 0) if now >= state.window_start + WINDOW_SECONDS else state


def authorize_spend(limits: SpendLimits, state: SpendState, now: int, amount: int) -> SpendDecision:
    if limits.max_per_tx == 0 or limits.daily_limit == 0 or limits.max_per_tx > limits.daily_limit:
        return SpendDecision(False, "InvalidLimits")
    if amount == 0:
        return SpendDecision(False, "ZeroAmount")
    if amount > limits.max_per_tx:
        return SpendDecision(False, "ExceedsPerTransactionLimit")
    w = current_window(state, now)
    spent = w.spent_in_window + amount
    if spent > limits.daily_limit:
        return SpendDecision(False, "ExceedsDailyLimit")
    return SpendDecision(True, next=SpendState(w.window_start, spent))


def remaining_allowance(limits: SpendLimits, state: SpendState, now: int) -> int:
    """Largest amount the agent could move right now without escalation."""
    w = current_window(state, now)
    left = max(limits.daily_limit - w.spent_in_window, 0)
    return min(left, limits.max_per_tx)


def breaker_would_trip(limit: int, state: SpendState, now: int, amount: int) -> bool:
    """True if spending ``amount`` would exceed the account-wide circuit breaker (``0`` = disabled)."""
    if limit == 0:
        return False
    w = current_window(state, now)
    return w.spent_in_window + amount > limit


def is_expired(expires_at: int | None, now: int) -> bool:
    return expires_at is not None and now >= expires_at


def has_op(mask: int, op: int = Ops.TRANSFER) -> bool:
    return op != 0 and (mask & op) == op
