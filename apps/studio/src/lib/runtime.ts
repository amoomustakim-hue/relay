"use client";

import { useEffect, useState } from "react";

/**
 * Integration point for the RELAY Runtime indexer (not yet released).
 *
 * Solana reverts rejected transactions, so attempts the program refused (ExceedsDailyLimit,
 * RecipientNotApproved, ...) leave no TransactionRecord. The runtime indexes them from
 * transaction logs. When a runtime URL is configured in Settings, the Studio calls:
 *
 *   GET {runtimeUrl}/v1/execution-accounts/{address}/attempts
 *   → { attempts: RuntimeAttempt[] }
 *
 * This contract is provisional and will follow the runtime's published API.
 */
export interface RuntimeAttempt {
  signature: string;
  timestamp: number;
  agent: string;
  amount: string;
  mint: string;
  status: "rejected" | "executed" | string;
  error?: string;
}

export type RuntimeState =
  | { status: "disabled" }
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ok"; attempts: RuntimeAttempt[] };

export function useRuntimeAttempts(runtimeUrl: string, address: string | null): RuntimeState {
  const [state, setState] = useState<RuntimeState>({ status: "disabled" });
  useEffect(() => {
    if (!runtimeUrl || !address) {
      setState({ status: "disabled" });
      return;
    }
    let cancelled = false;
    setState({ status: "loading" });
    fetch(`${runtimeUrl}/v1/execution-accounts/${address}/attempts`, { headers: { accept: "application/json" } })
      .then(async (r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const body = (await r.json()) as { attempts?: RuntimeAttempt[] };
        if (!Array.isArray(body.attempts)) throw new Error("unexpected response shape");
        if (!cancelled) setState({ status: "ok", attempts: body.attempts });
      })
      .catch((e: unknown) => {
        if (!cancelled) setState({ status: "error", message: e instanceof Error ? e.message : String(e) });
      });
    return () => {
      cancelled = true;
    };
  }, [runtimeUrl, address]);
  return state;
}
