import { PublicKey } from "@solana/web3.js";
import { fromBaseUnits, RelayError } from "@relay-protocol/sdk";
import { CliError, ERROR_HINTS, explainLowLevel } from "./errors.js";

/** Convert SDK values (bigint, PublicKey, Date, nested objects) into JSON-safe plain data. */
export function toPlain(v: unknown): unknown {
  if (v === null || v === undefined) return v ?? null;
  if (typeof v === "bigint") return v.toString();
  if (v instanceof PublicKey) return v.toBase58();
  if (v instanceof Date) return v.toISOString();
  if (Array.isArray(v)) return v.map(toPlain);
  if (typeof v === "object") {
    // Duck-typed PublicKey from another web3.js copy.
    const maybe = v as { toBase58?: () => string; _bn?: unknown };
    if (typeof maybe.toBase58 === "function" && maybe._bn !== undefined) return maybe.toBase58();
    const out: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(v)) if (val !== undefined) out[k] = toPlain(val);
    return out;
  }
  return v;
}

export function toJson(v: unknown): string {
  return JSON.stringify(toPlain(v), null, 2);
}

/** Base units -> "12.5" (decimal token units). */
export function formatAmount(base: bigint, decimals: number): string {
  return fromBaseUnits(base, decimals);
}

/** Base units -> { raw, ui } for JSON output. */
export function amountJson(base: bigint, decimals: number): { raw: string; ui: string; decimals: number } {
  return { raw: base.toString(), ui: fromBaseUnits(base, decimals), decimals };
}

export function formatTime(secs: bigint | number | null | undefined, zeroText = "never"): string {
  if (secs === null || secs === undefined) return zeroText;
  const n = Number(secs);
  if (n === 0) return zeroText;
  return new Date(n * 1000).toISOString().replace(".000Z", "Z");
}

/** Aligned "key  value" lines. */
export function kv(rows: [string, string | number | bigint | boolean | null | undefined][], indent = 0): string {
  const width = Math.max(0, ...rows.map(([k]) => k.length));
  const pad = " ".repeat(indent);
  return rows.map(([k, v]) => `${pad}${(k + ":").padEnd(width + 2)}${v === null || v === undefined ? "-" : String(v)}`).join("\n");
}

/** Simple left-aligned table. */
export function table(headers: string[], rows: string[][], indent = 0): string {
  if (rows.length === 0) return " ".repeat(indent) + "(none)";
  const widths = headers.map((h, i) => Math.max(h.length, ...rows.map((r) => (r[i] ?? "").length)));
  const pad = " ".repeat(indent);
  const line = (cells: string[]) => pad + cells.map((c, i) => (c ?? "").padEnd(widths[i])).join("  ").trimEnd();
  return [line(headers), line(widths.map((w) => "-".repeat(w))), ...rows.map(line)].join("\n");
}

export function short(pk: PublicKey | string, n = 4): string {
  const s = typeof pk === "string" ? pk : pk.toBase58();
  return s.length <= 2 * n + 1 ? s : `${s.slice(0, n)}…${s.slice(-n)}`;
}

export interface ErrorReport {
  ok: false;
  error: {
    name: string;
    message: string;
    code?: number;
    source?: string;
    hint?: string;
    signature?: string;
    explorerUrl?: string;
    /** true: landed on-chain and failed; false: rejected during simulation; null: unknown. */
    landed?: boolean | null;
    logs?: string[];
  };
}

/** A transaction failure, enriched with whether it landed on-chain. */
export class TxFailure extends Error {
  constructor(readonly report: ErrorReport["error"]) {
    super(`${report.name}: ${report.message}`);
    this.name = "TxFailure";
  }
}

export function errorReport(err: unknown): ErrorReport {
  if (err instanceof TxFailure) return { ok: false, error: err.report };
  if (err instanceof CliError) return { ok: false, error: { name: "CliError", message: err.message, hint: err.hint } };
  if (err instanceof RelayError)
    return {
      ok: false,
      error: { name: err.info.name, message: err.info.message, code: err.info.code, source: err.info.source, hint: ERROR_HINTS[err.info.name], signature: err.signature, logs: err.logs },
    };
  const low = explainLowLevel(err);
  if (low) return { ok: false, error: { name: "Error", message: low.message, hint: low.hint } };
  return { ok: false, error: { name: (err as Error)?.name ?? "Error", message: err instanceof Error ? err.message : String(err) } };
}

export function renderError(report: ErrorReport): string {
  const e = report.error;
  const lines = [`Error: ${e.name === "CliError" || e.name === "Error" ? "" : `${e.name}${e.code !== undefined ? ` (${e.code})` : ""}: `}${e.message}`];
  if (e.landed === true) lines.push("  The transaction LANDED on-chain and was rejected by the program (fees were charged).");
  if (e.landed === false) lines.push("  Rejected during simulation: the transaction never reached the chain.");
  if (e.signature) lines.push(`  Signature: ${e.signature}`);
  if (e.explorerUrl) lines.push(`  Explorer:  ${e.explorerUrl}`);
  if (e.hint) lines.push(`  Hint: ${e.hint}`);
  return lines.join("\n");
}

/** Prints either JSON (machine-readable) or human text. */
export class Output {
  constructor(readonly json: boolean) {}

  /** Print a result: `data` as JSON in --json mode, else the `human` text. */
  result(data: unknown, human: string | (() => string)): void {
    if (this.json) process.stdout.write(toJson(data) + "\n");
    else process.stdout.write((typeof human === "function" ? human() : human) + "\n");
  }

  /** Progress / informational messages (stderr in --json mode so stdout stays parseable). */
  info(msg: string): void {
    if (this.json) process.stderr.write(msg + "\n");
    else process.stdout.write(msg + "\n");
  }

  warn(msg: string): void {
    process.stderr.write(`Warning: ${msg}\n`);
  }

  error(err: unknown): void {
    const rep = errorReport(err);
    if (this.json) process.stdout.write(toJson(rep) + "\n");
    else process.stderr.write(renderError(rep) + "\n");
  }
}
