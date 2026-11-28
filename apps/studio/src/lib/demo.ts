"use client";

import { Connection, LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";

/** Base URL of the demo faucet API (same origin when empty). */
export const DEMO_API = process.env.NEXT_PUBLIC_DEMO_API ?? "";
export const DEMO_MIN_LAMPORTS = Math.round(0.05 * LAMPORTS_PER_SOL);

export type FundResult =
  | { status: "funded"; signature?: string; lamports?: number }
  | { status: "rate_limited"; retryAfter: number }
  | { status: "unavailable"; detail: string };

/** POST {DEMO_API}/api/demo/fund {"owner"} → funds a throwaway demo owner with test SOL. */
export async function requestDemoFunds(owner: PublicKey): Promise<FundResult> {
  let res: Response;
  try {
    res = await fetch(`${DEMO_API}/api/demo/fund`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ owner: owner.toBase58() }),
    });
  } catch (e) {
    return { status: "unavailable", detail: e instanceof Error ? e.message : "network error" };
  }
  let body: { ok?: boolean; signature?: string; lamports?: number; error?: string; retryAfter?: number } = {};
  try {
    body = await res.json();
  } catch {
    /* non-JSON (e.g. static host 404 page) */
  }
  if (res.ok && body.ok) return { status: "funded", signature: body.signature, lamports: body.lamports };
  if (res.status === 429 || body.error === "rate_limited") return { status: "rate_limited", retryAfter: Number(body.retryAfter ?? 60) };
  return { status: "unavailable", detail: body.error ?? `HTTP ${res.status}` };
}

/** Poll until the owner holds at least `min` lamports, or give up after `timeoutMs`. */
export async function waitForBalance(connection: Connection, owner: PublicKey, min: number, timeoutMs = 45_000, onTick?: (lamports: number) => void): Promise<number> {
  const until = Date.now() + timeoutMs;
  for (;;) {
    const bal = await connection.getBalance(owner, "confirmed").catch(() => 0);
    onTick?.(bal);
    if (bal >= min) return bal;
    if (Date.now() > until) throw new Error("Funds did not arrive in time. Devnet may be congested; try again in a minute.");
    await new Promise((r) => setTimeout(r, 2000));
  }
}
