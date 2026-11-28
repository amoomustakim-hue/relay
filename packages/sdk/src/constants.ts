import { PublicKey } from "@solana/web3.js";
import { Buffer } from "buffer";
import { IDL } from "./idl.js";

/** RELAY Core program address (Devnet). */
export const RELAY_PROGRAM_ID = new PublicKey((IDL as unknown as { address: string }).address);

export const SEEDS = {
  executionAccount: Buffer.from("execution_account"),
  vault: Buffer.from("vault"),
  agent: Buffer.from("agent"),
  policy: Buffer.from("policy"),
  record: Buffer.from("record"),
  request: Buffer.from("request"),
} as const;

/** Operation bits for `allowedOps` (mirrors `relay_policies::ops`). */
export const Ops = {
  TRANSFER: 1 << 0,
  ALL_SUPPORTED: 1 << 0,
} as const;

/** `TransactionRecord.outcome` values. */
export const Outcome = {
  EXECUTED: 0,
  BLOCKED_BY_BREAKER: 1,
  APPROVED_BY_OWNER: 2,
} as const;
export type OutcomeName = "executed" | "blocked_by_breaker" | "approved_by_owner";

export function outcomeName(code: number): OutcomeName {
  switch (code) {
    case Outcome.EXECUTED:
      return "executed";
    case Outcome.BLOCKED_BY_BREAKER:
      return "blocked_by_breaker";
    case Outcome.APPROVED_BY_OWNER:
      return "approved_by_owner";
    default:
      throw new Error(`unknown outcome ${code}`);
  }
}

/** Length of the utf-8 purpose field. */
export const PURPOSE_LEN = 64;
/** 24h spending window. */
export const WINDOW_SECONDS = 86_400;
export const MIN_REQUEST_TTL = 60;
export const MAX_REQUEST_TTL = 7 * 86_400;

/** Byte offset of `execution_account` in Vault/Agent/Policy/Record/Request accounts (disc + version + bump). */
export const EXECUTION_ACCOUNT_FIELD_OFFSET = 8 + 1 + 1;
/** Byte offset of `owner` in ExecutionAccount (disc + version + bump + creator + account_id). */
export const OWNER_FIELD_OFFSET = 8 + 1 + 1 + 32 + 8;

export type Cluster = "devnet" | "mainnet-beta" | "testnet" | "localnet";

export function explorerTx(signature: string, cluster: Cluster = "devnet"): string {
  return `https://explorer.solana.com/tx/${signature}${cluster === "mainnet-beta" ? "" : `?cluster=${cluster === "localnet" ? "custom" : cluster}`}`;
}

export function explorerAddress(address: PublicKey | string, cluster: Cluster = "devnet"): string {
  return `https://explorer.solana.com/address/${address.toString()}${cluster === "mainnet-beta" ? "" : `?cluster=${cluster === "localnet" ? "custom" : cluster}`}`;
}
