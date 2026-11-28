import { PublicKey } from "@solana/web3.js";
import { fromBaseUnits, toBaseUnits } from "@relay-protocol/sdk";

export function shortAddr(a: PublicKey | string, n = 4): string {
  const s = a.toString();
  return s.length <= n * 2 + 1 ? s : `${s.slice(0, n)}…${s.slice(-n)}`;
}

/** Base units → grouped decimal string, e.g. 1234500000n (6 dp) → "1,234.5". */
export function fmtAmount(v: bigint, decimals: number | undefined): string {
  if (decimals === undefined) return `${v.toString()} (base units)`;
  const s = fromBaseUnits(v, decimals);
  const [w, f] = s.split(".");
  const grouped = w.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return f ? `${grouped}.${f}` : grouped;
}

export function fmtTime(unix: bigint | number | null | undefined): string {
  if (unix === null || unix === undefined) return "—";
  const n = Number(unix);
  if (!n) return "—";
  const d = new Date(n * 1000);
  return d.toISOString().replace("T", " ").replace(/\.\d+Z$/, " UTC");
}

export function fmtRelative(unix: bigint | number, nowMs = Date.now()): string {
  const diff = Number(unix) - Math.floor(nowMs / 1000);
  const abs = Math.abs(diff);
  const unit = abs < 60 ? `${abs}s` : abs < 3600 ? `${Math.floor(abs / 60)}m` : abs < 86400 ? `${Math.floor(abs / 3600)}h ${Math.floor((abs % 3600) / 60)}m` : `${Math.floor(abs / 86400)}d ${Math.floor((abs % 86400) / 3600)}h`;
  return diff >= 0 ? `in ${unit}` : `${unit} ago`;
}

export function fmtCountdown(unix: bigint, nowMs = Date.now()): string {
  let s = Number(unix) - Math.floor(nowMs / 1000);
  if (s <= 0) return "expired";
  const d = Math.floor(s / 86400);
  s %= 86400;
  const h = Math.floor(s / 3600);
  s %= 3600;
  const m = Math.floor(s / 60);
  s %= 60;
  const pad = (x: number) => x.toString().padStart(2, "0");
  return `${d ? `${d}d ` : ""}${pad(h)}:${pad(m)}:${pad(s)}`;
}

export function parsePubkey(s: string): PublicKey | null {
  try {
    const t = s.trim();
    if (!t) return null;
    return new PublicKey(t);
  } catch {
    return null;
  }
}

/** Parse a decimal amount typed by the user into base units with the mint's decimals. */
export function parseAmount(input: string, decimals: number, opts: { allowZero?: boolean } = {}): { value?: bigint; error?: string } {
  const s = input.replace(/,/g, "").trim();
  if (!s) return { error: "Required" };
  try {
    const value = toBaseUnits(s, decimals);
    if (value === 0n && !opts.allowZero) return { error: "Must be greater than zero" };
    if (value > 18_446_744_073_709_551_615n) return { error: "Exceeds u64" };
    return { value };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Invalid amount" };
  }
}

export function nowSec(): bigint {
  return BigInt(Math.floor(Date.now() / 1000));
}

export const OUTCOME_LABEL: Record<string, string> = {
  executed: "Executed",
  blocked_by_breaker: "Blocked by breaker",
  approved_by_owner: "Approved by owner",
};

export function errMessage(e: unknown): string {
  if (e && typeof e === "object" && "info" in e) {
    const info = (e as { info: { name: string; message: string; code?: number } }).info;
    return `${info.name}${info.code ? ` (${info.code})` : ""}: ${info.message}`;
  }
  if (e instanceof Error) return e.message;
  return String(e);
}
