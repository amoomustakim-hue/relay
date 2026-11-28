import { sha256 } from "@noble/hashes/sha256";
import { Buffer } from "buffer";
import { PURPOSE_LEN } from "./constants.js";

/** Encode a human-readable purpose into the program's fixed 64-byte field (UTF-8, zero-padded). */
export function encodePurpose(purpose: string): number[] {
  const bytes = new TextEncoder().encode(purpose.trim());
  if (bytes.length === 0) throw new Error("purpose must not be empty");
  if (bytes.length > PURPOSE_LEN) throw new Error(`purpose is ${bytes.length} bytes; max ${PURPOSE_LEN}`);
  const out = new Array<number>(PURPOSE_LEN).fill(0);
  bytes.forEach((b, i) => (out[i] = b));
  return out;
}

/** Decode a zero-padded UTF-8 byte field. */
export function decodeFixedString(bytes: ArrayLike<number>): string {
  const arr = Array.from(bytes);
  const end = arr.indexOf(0);
  return new TextDecoder().decode(Uint8Array.from(end === -1 ? arr : arr.slice(0, end)));
}

/** Encode an agent label into 32 bytes. */
export function encodeLabel(label: string): number[] {
  const bytes = new TextEncoder().encode(label);
  if (bytes.length > 32) throw new Error("label must be at most 32 bytes");
  const out = new Array<number>(32).fill(0);
  bytes.forEach((b, i) => (out[i] = b));
  return out;
}

/** 16-byte request id (UUID v4) used for off-chain idempotency correlation. */
export function newRequestId(): { id: string; bytes: number[] } {
  const id = globalThis.crypto.randomUUID();
  return { id, bytes: Array.from(Buffer.from(id.replace(/-/g, ""), "hex")) };
}

export function requestIdToString(bytes: ArrayLike<number>): string {
  const h = Buffer.from(Array.from(bytes)).toString("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** SHA-256 commitment to the agent's reasoning or prompt, stored on-chain as `intent_hash`. */
export function intentHash(text: string): number[] {
  return Array.from(sha256(new TextEncoder().encode(text)));
}

export const ZERO_HASH: number[] = new Array(32).fill(0);

/** Parse a decimal token amount ("12.5") into base units using the mint's decimals. */
export function toBaseUnits(amount: string | number, decimals: number): bigint {
  const s = typeof amount === "number" ? amount.toString() : amount.trim();
  if (!/^\d+(\.\d+)?$/.test(s)) throw new Error(`invalid amount: ${amount}`);
  const [whole, frac = ""] = s.split(".");
  if (frac.length > decimals) throw new Error(`amount has more than ${decimals} decimal places`);
  return BigInt(whole) * 10n ** BigInt(decimals) + BigInt(frac.padEnd(decimals, "0") || "0");
}

/** Format base units as a decimal string. */
export function fromBaseUnits(amount: bigint | number | string, decimals: number): string {
  const v = BigInt(amount.toString());
  const base = 10n ** BigInt(decimals);
  const whole = v / base;
  const frac = (v % base).toString().padStart(decimals, "0").replace(/0+$/, "");
  return frac ? `${whole}.${frac}` : whole.toString();
}
