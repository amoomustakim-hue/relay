// Demo funding for one-click "demo sign-in" (Devnet only).
//
// The browser creates a throwaway owner keypair and asks this function for a small amount of
// Devnet test SOL so it can create its own RELAY Execution Account without a wallet extension.
// Safeguards: Devnet-only RPC guard, on-curve address check (no PDAs), per-IP and per-instance
// rate limits, skip already-funded addresses, and a floor on the funder balance.
// The funder key is a DEDICATED demo wallet (env DEMO_FUNDER_SECRET_KEY), never the program's
// upgrade authority. Devnet SOL has no monetary value.

import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, SystemProgram, Transaction } from "@solana/web3.js";

export const DEVNET_GENESIS = "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";

export interface DemoFundConfig {
  rpcUrl: string;
  lamports: number;
  /** Refuse to fund when the funder would drop below this. */
  minFunderLamports: number;
  /** Treat addresses holding at least this as already funded. */
  alreadyFundedLamports: number;
  perIpPerHour: number;
  perInstancePerHour: number;
}

export function configFromEnv(env: Record<string, string | undefined>): DemoFundConfig {
  const num = (v: string | undefined, d: number) => (v && Number.isFinite(Number(v)) ? Number(v) : d);
  return {
    rpcUrl: env.RELAY_RPC_URL || "https://api.devnet.solana.com",
    lamports: Math.min(num(env.DEMO_FUND_LAMPORTS, 0.1 * LAMPORTS_PER_SOL), 0.5 * LAMPORTS_PER_SOL),
    minFunderLamports: num(env.DEMO_MIN_FUNDER_LAMPORTS, 0.5 * LAMPORTS_PER_SOL),
    alreadyFundedLamports: num(env.DEMO_ALREADY_FUNDED_LAMPORTS, 0.05 * LAMPORTS_PER_SOL),
    perIpPerHour: num(env.DEMO_PER_IP_PER_HOUR, 3),
    perInstancePerHour: num(env.DEMO_PER_INSTANCE_PER_HOUR, 60),
  };
}

export function parseFunderKey(secret: string | undefined): Keypair | null {
  if (!secret) return null;
  try {
    const bytes = JSON.parse(secret) as number[];
    if (!Array.isArray(bytes) || bytes.length !== 64) return null;
    return Keypair.fromSecretKey(Uint8Array.from(bytes));
  } catch {
    return null;
  }
}

/** Validate the requested recipient: a real ed25519 wallet address (not a PDA). */
export function parseOwner(body: unknown): PublicKey | null {
  const owner = (body as { owner?: unknown } | null)?.owner;
  if (typeof owner !== "string" || owner.length < 32 || owner.length > 44) return null;
  try {
    const pk = new PublicKey(owner);
    return PublicKey.isOnCurve(pk.toBytes()) ? pk : null;
  } catch {
    return null;
  }
}

/** Sliding-window limiter (in memory: best effort per serverless instance). */
export class RateLimiter {
  private hits = new Map<string, number[]>();
  constructor(private readonly limit: number, private readonly windowMs = 3_600_000) {}

  /** Returns seconds to wait, or 0 if allowed (and records the hit). */
  take(key: string, now = Date.now()): number {
    const recent = (this.hits.get(key) ?? []).filter((t) => now - t < this.windowMs);
    if (recent.length >= this.limit) {
      this.hits.set(key, recent);
      return Math.ceil((this.windowMs - (now - recent[0])) / 1000);
    }
    recent.push(now);
    this.hits.set(key, recent);
    return 0;
  }
}

export type FundResult =
  | { status: 200; body: { ok: true; signature: string | null; lamports: number; alreadyFunded?: boolean } }
  | { status: 400 | 405 | 429 | 503; body: { ok: false; error: string; retryAfter?: number } };

export interface FundDeps {
  connection: Pick<Connection, "getGenesisHash" | "getBalance" | "getLatestBlockhash" | "sendRawTransaction" | "confirmTransaction">;
  funder: Keypair | null;
  config: DemoFundConfig;
  ipLimiter: RateLimiter;
  globalLimiter: RateLimiter;
}

let genesisChecked = false;

export async function handleFund(
  method: string | undefined,
  ip: string,
  body: unknown,
  deps: FundDeps,
): Promise<FundResult> {
  if (method !== "POST") return { status: 405, body: { ok: false, error: "method_not_allowed" } };
  const owner = parseOwner(body);
  if (!owner) return { status: 400, body: { ok: false, error: "invalid_owner" } };
  if (!deps.funder) return { status: 503, body: { ok: false, error: "demo_unavailable" } };

  if (!genesisChecked) {
    const genesis = await deps.connection.getGenesisHash();
    if (genesis !== DEVNET_GENESIS) return { status: 503, body: { ok: false, error: "not_devnet" } };
    genesisChecked = true;
  }

  const current = await deps.connection.getBalance(owner, "confirmed");
  if (current >= deps.config.alreadyFundedLamports) {
    return { status: 200, body: { ok: true, signature: null, lamports: 0, alreadyFunded: true } };
  }

  const ipWait = deps.ipLimiter.take(ip);
  if (ipWait) return { status: 429, body: { ok: false, error: "rate_limited", retryAfter: ipWait } };
  const globalWait = deps.globalLimiter.take("all");
  if (globalWait) return { status: 429, body: { ok: false, error: "rate_limited", retryAfter: globalWait } };

  const funderBalance = await deps.connection.getBalance(deps.funder.publicKey, "confirmed");
  if (funderBalance - deps.config.lamports < deps.config.minFunderLamports) {
    return { status: 503, body: { ok: false, error: "demo_unavailable" } };
  }

  const { blockhash, lastValidBlockHeight } = await deps.connection.getLatestBlockhash("confirmed");
  const tx = new Transaction({ feePayer: deps.funder.publicKey, blockhash, lastValidBlockHeight }).add(
    SystemProgram.transfer({ fromPubkey: deps.funder.publicKey, toPubkey: owner, lamports: deps.config.lamports }),
  );
  tx.sign(deps.funder);
  const signature = await deps.connection.sendRawTransaction(tx.serialize(), { maxRetries: 5 });
  await deps.connection.confirmTransaction({ signature, blockhash, lastValidBlockHeight }, "confirmed");
  return { status: 200, body: { ok: true, signature, lamports: deps.config.lamports } };
}

/** Test hook. */
export function _resetGenesisCheck() {
  genesisChecked = false;
}
