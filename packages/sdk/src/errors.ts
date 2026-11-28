import { IDL } from "./idl.js";

export interface RelayErrorInfo {
  /** Numeric program error code (e.g. 6012), if one could be decoded. */
  code?: number;
  /** Error name, e.g. "ExceedsPerTransactionLimit". */
  name: string;
  /** Human-readable message. */
  message: string;
  /** "relay" for RELAY Core errors, "anchor" for framework constraint errors, "solana" otherwise. */
  source: "relay" | "anchor" | "solana";
}

const RELAY_ERRORS = new Map<number, { name: string; msg: string }>(
  ((IDL as unknown as { errors: { code: number; name: string; msg: string }[] }).errors ?? []).map((e) => [
    e.code,
    { name: e.name, msg: e.msg },
  ]),
);

/** The Anchor framework errors RELAY's constraints can raise. */
const ANCHOR_ERRORS: Record<number, string> = {
  2000: "ConstraintMut",
  2001: "ConstraintHasOne",
  2002: "ConstraintSigner",
  2003: "ConstraintRaw",
  2006: "ConstraintSeeds",
  2012: "ConstraintAddress",
  2014: "ConstraintTokenMint",
  2015: "ConstraintTokenOwner",
  2040: "ConstraintDuplicateMutableAccount",
  3002: "AccountDiscriminatorMismatch",
  3007: "AccountOwnedByWrongProgram",
  3008: "InvalidProgramId",
  3012: "AccountNotInitialized",
};

/** Look up a program error code. */
export function relayErrorFromCode(code: number): RelayErrorInfo {
  const relay = RELAY_ERRORS.get(code);
  if (relay) return { code, name: relay.name, message: relay.msg, source: "relay" };
  const anchor = ANCHOR_ERRORS[code];
  if (anchor) return { code, name: anchor, message: `Anchor constraint failed: ${anchor}`, source: "anchor" };
  return { code, name: `Custom(${code})`, message: `Program error ${code}`, source: "solana" };
}

/**
 * Decode an error from a transaction `meta.err`, an exception, or program logs.
 * Works for both preflight (simulation) failures and failures that landed on-chain.
 */
export function decodeRelayError(err: unknown, logs?: string[] | null): RelayErrorInfo {
  // 1. Structured: { InstructionError: [idx, { Custom: n }] }
  const ie = (err as { InstructionError?: [number, unknown] } | null)?.InstructionError;
  if (ie && typeof ie[1] === "object" && ie[1] !== null && "Custom" in (ie[1] as object)) {
    return relayErrorFromCode((ie[1] as { Custom: number }).Custom);
  }
  // 2. Logs: "Error Code: X. Error Number: N." or "custom program error: 0x..."
  const allLogs = [...(logs ?? []), ...(((err as { logs?: string[] })?.logs as string[]) ?? [])];
  for (const line of allLogs) {
    const m = /Error Number: (\d+)/.exec(line);
    if (m) return relayErrorFromCode(Number(m[1]));
  }
  for (const line of allLogs) {
    const m = /custom program error: 0x([0-9a-fA-F]+)/.exec(line);
    if (m) return relayErrorFromCode(parseInt(m[1], 16));
  }
  // 3. Message text
  const text = err instanceof Error ? err.message : JSON.stringify(err);
  const m = /custom program error: 0x([0-9a-fA-F]+)/.exec(text ?? "");
  if (m) return relayErrorFromCode(parseInt(m[1], 16));
  return { name: "TransactionFailed", message: text ?? "unknown error", source: "solana" };
}

/** Thrown by SDK helpers that need a successful result. */
export class RelayError extends Error {
  constructor(
    public readonly info: RelayErrorInfo,
    public readonly signature?: string,
    public readonly logs?: string[],
  ) {
    super(`${info.name}: ${info.message}`);
    this.name = "RelayError";
  }
}
