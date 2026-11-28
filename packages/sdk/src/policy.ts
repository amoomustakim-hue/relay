// TypeScript mirror of `modules/relay-policies` for ADVISORY preflight checks and UI display.
// The on-chain program is the only authority; these functions exist so agents and dashboards can
// explain a decision before (or instead of) sending a transaction that would be rejected.

import { Ops, WINDOW_SECONDS } from "./constants.js";

export interface SpendLimits {
  maxPerTx: bigint;
  dailyLimit: bigint;
}
export interface SpendState {
  windowStart: bigint;
  spentInWindow: bigint;
}

export function currentWindow(state: SpendState, now: bigint): SpendState {
  return now >= state.windowStart + BigInt(WINDOW_SECONDS) ? { windowStart: now, spentInWindow: 0n } : state;
}

export type SpendDecision =
  | { ok: true; next: SpendState }
  | { ok: false; reason: "ZeroAmount" | "ExceedsPerTransactionLimit" | "ExceedsDailyLimit" | "InvalidLimits" };

export function authorizeSpend(limits: SpendLimits, state: SpendState, now: bigint, amount: bigint): SpendDecision {
  if (limits.maxPerTx === 0n || limits.dailyLimit === 0n || limits.maxPerTx > limits.dailyLimit)
    return { ok: false, reason: "InvalidLimits" };
  if (amount === 0n) return { ok: false, reason: "ZeroAmount" };
  if (amount > limits.maxPerTx) return { ok: false, reason: "ExceedsPerTransactionLimit" };
  const w = currentWindow(state, now);
  const spent = w.spentInWindow + amount;
  if (spent > limits.dailyLimit) return { ok: false, reason: "ExceedsDailyLimit" };
  return { ok: true, next: { windowStart: w.windowStart, spentInWindow: spent } };
}

export function remainingAllowance(limits: SpendLimits, state: SpendState, now: bigint): bigint {
  const w = currentWindow(state, now);
  const left = limits.dailyLimit > w.spentInWindow ? limits.dailyLimit - w.spentInWindow : 0n;
  return left < limits.maxPerTx ? left : limits.maxPerTx;
}

export function breakerWouldTrip(limit: bigint, state: SpendState, now: bigint, amount: bigint): boolean {
  if (limit === 0n) return false;
  const w = currentWindow(state, now);
  return w.spentInWindow + amount > limit;
}

export function isExpired(expiresAt: bigint | null, now: bigint): boolean {
  return expiresAt !== null && now >= expiresAt;
}

export function hasOp(mask: number, op: number = Ops.TRANSFER): boolean {
  return op !== 0 && (mask & op) === op;
}
