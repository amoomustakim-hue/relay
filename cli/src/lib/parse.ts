import { PublicKey } from "@solana/web3.js";
import { toBaseUnits } from "@relay-protocol/sdk";
import { CliError } from "./errors.js";

export const CLUSTERS = ["devnet", "localnet", "mainnet-beta"] as const;
export type CliCluster = (typeof CLUSTERS)[number];

export function parseCluster(value: string): CliCluster {
  if ((CLUSTERS as readonly string[]).includes(value)) return value as CliCluster;
  throw new CliError(`Unknown cluster "${value}".`, `Use one of: ${CLUSTERS.join(", ")}.`);
}

export function parsePubkey(value: string, what = "address"): PublicKey {
  try {
    const pk = new PublicKey(value.trim());
    return pk;
  } catch {
    throw new CliError(`Invalid ${what}: "${value}" is not a base58 Solana public key.`);
  }
}

/**
 * Parse a decimal token amount typed by the user ("12.5") into base units using the mint's
 * on-chain decimals. Rejects negatives, exponents, too many decimal places and (unless allowed) zero.
 */
export function parseAmount(value: string, decimals: number, opts: { what?: string; allowZero?: boolean } = {}): bigint {
  const what = opts.what ?? "amount";
  const s = value.trim().replace(/_/g, "");
  if (!/^\d+(\.\d+)?$/.test(s) && !/^\.\d+$/.test(s))
    throw new CliError(`Invalid ${what}: "${value}". Use a plain decimal number of tokens, e.g. 12.5`);
  let base: bigint;
  try {
    base = toBaseUnits(s.startsWith(".") ? `0${s}` : s, decimals);
  } catch (e) {
    throw new CliError(`Invalid ${what}: "${value}": ${(e as Error).message} (this mint has ${decimals} decimals).`);
  }
  if (base > 0xffff_ffff_ffff_ffffn) throw new CliError(`Invalid ${what}: "${value}" overflows a u64.`);
  if (base === 0n && !opts.allowZero) throw new CliError(`Invalid ${what}: must be greater than zero.`);
  return base;
}

/**
 * Parse an expiry as unix seconds ("1767225600") or an ISO-8601 date ("2026-12-31" /
 * "2026-12-31T23:59:59Z"). Returns unix seconds; must be in the future.
 */
export function parseExpiry(value: string, nowSeconds = Math.floor(Date.now() / 1000)): bigint {
  const s = value.trim();
  let secs: number;
  if (/^\d+$/.test(s)) {
    secs = Number(s);
    if (secs > 100_000_000_000)
      throw new CliError(`Invalid --expires "${value}": looks like milliseconds.`, "Pass unix SECONDS or an ISO date such as 2026-12-31T00:00:00Z.");
  } else {
    const ms = Date.parse(s);
    if (Number.isNaN(ms) || !/^\d{4}-\d{2}-\d{2}/.test(s))
      throw new CliError(`Invalid --expires "${value}".`, "Pass unix seconds (1767225600) or an ISO date (2026-12-31 or 2026-12-31T23:59:59Z).");
    secs = Math.floor(ms / 1000);
  }
  if (secs <= nowSeconds)
    throw new CliError(`--expires ${value} is in the past (${new Date(secs * 1000).toISOString()}).`, "The expiry must be in the future.");
  return BigInt(secs);
}

export function parsePositiveInt(value: string, what: string, min = 0, max = Number.MAX_SAFE_INTEGER): number {
  if (!/^\d+$/.test(value.trim())) throw new CliError(`Invalid ${what}: "${value}" is not a non-negative integer.`);
  const n = Number(value);
  if (n < min || n > max) throw new CliError(`Invalid ${what}: must be between ${min} and ${max}.`);
  return n;
}
