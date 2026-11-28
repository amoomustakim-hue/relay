"use client";

import { useEffect, useState } from "react";

/**
 * Integration with the RELAY Runtime indexer (`runtime/`).
 *
 * Solana reverts rejected transactions, so attempts the program refused (ExceedsDailyLimit,
 * RecipientNotApproved, ...) leave no TransactionRecord. The runtime indexes them from
 * transaction logs. When a runtime URL is configured in Settings, the Studio calls:
 *
 *   GET {runtimeUrl}/v1/accounts/{executionAccount}/activity?limit=50
 *   → { items: [{ signature, block_time, agent, instruction, status, error, explorer_url, ... }] }
 */
export interface RuntimeAttempt {
  signature: string;
  timestamp: number | null;
  agent: string | null;
  instruction: string | null;
  status: "rejected" | "succeeded" | string;
  error?: string;
  explorerUrl?: string;
}

export type RuntimeState =
  | { status: "disabled" }
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ok"; attempts: RuntimeAttempt[] };

interface ActivityItem {
  signature: string;
  block_time: number | null;
  agent: string | null;
  instruction: string | null;
  status: string;
  error: { name?: string | null } | null;
  explorer_url?: string;
}

export function useRuntimeAttempts(runtimeUrl: string, address: string | null): RuntimeState {
  const [state, setState] = useState<RuntimeState>({ status: "disabled" });
  useEffect(() => {
    if (!runtimeUrl || !address) {
      setState({ status: "disabled" });
      return;
    }
    let cancelled = false;
    setState({ status: "loading" });
    const base = runtimeUrl.replace(/\/+$/, "");
    fetch(`${base}/v1/accounts/${address}/activity?limit=50`, { headers: { accept: "application/json" } })
      .then(async (r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const body = (await r.json()) as { items?: ActivityItem[] };
        if (!Array.isArray(body.items)) throw new Error("unexpected response shape");
        const attempts: RuntimeAttempt[] = body.items.map((i) => ({
          signature: i.signature,
          timestamp: i.block_time,
          agent: i.agent,
          instruction: i.instruction,
          status: i.status,
          error: i.error?.name ?? undefined,
          explorerUrl: i.explorer_url,
        }));
        if (!cancelled) setState({ status: "ok", attempts });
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
