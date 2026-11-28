// @anchor-lang/core is CommonJS; Node 22 can't see its named exports from ESM. Resolve both shapes.
import * as anchorNs from "@anchor-lang/core";
import type { Idl } from "@anchor-lang/core";
const anchorMod = anchorNs as unknown as typeof anchorNs & { default?: typeof anchorNs };
const anchor: typeof anchorNs =
  anchorMod.BN && anchorMod.BorshCoder && anchorMod.EventParser ? anchorMod : (anchorMod.default as typeof anchorNs);
export const { BN, BorshCoder, EventParser } = anchor;
export type BN = anchorNs.BN;
import { decodeFixedString, decodeRelayError, explorerTx, IDL, requestIdToString } from "@relay-protocol/sdk";
import type { Cluster } from "@relay-protocol/sdk";
import {
  LoadedAddresses,
  Message,
  MessageCompiledInstruction,
  PublicKey,
  TransactionError,
  VersionedMessage,
} from "@solana/web3.js";
import { Buffer } from "node:buffer";

import type { ChainTransaction, DecodedEvent, WebhookEvent } from "./types.js";

const idl = IDL as unknown as Idl;
export const coder = new BorshCoder(idl);

/** Minimal shape of `getTransaction(sig, { maxSupportedTransactionVersion: 0 })`. */
export interface RpcTransaction {
  slot: number;
  blockTime?: number | null;
  transaction: { message: VersionedMessage | Message; signatures: string[] };
  meta: {
    err: TransactionError | null;
    logMessages?: string[] | null;
    loadedAddresses?: LoadedAddresses;
  } | null;
}

export interface DecodedRelayInstruction {
  /** Index of the instruction within the transaction (top level). */
  index: number;
  name: string;
  /** IDL account name -> base58 address (undefined if it lives in an unresolved lookup table). */
  accounts: Record<string, string | undefined>;
  args: Record<string, unknown>;
}

// ------------------------------------------------------------------ JSON conversion

const BYTE_STRING_FIELDS = new Set(["purpose", "label"]);
const UUID_FIELDS = new Set(["request_id", "requestId"]);

/** Turn Anchor-decoded values (PublicKey, BN, byte arrays) into JSON-safe values. */
export function toJson(value: unknown, key = ""): unknown {
  if (value === null || value === undefined) return null;
  if (value instanceof PublicKey) return value.toBase58();
  if (BN.isBN(value)) return (value as BN).toString(10);
  if (typeof value === "bigint") return value.toString(10);
  if (value instanceof Uint8Array) return bytesField(Array.from(value), key);
  if (Array.isArray(value)) {
    if (value.length > 0 && value.every((v) => typeof v === "number")) return bytesField(value as number[], key);
    return value.map((v) => toJson(v));
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) out[k] = toJson(v, k);
    return out;
  }
  return value;
}

function bytesField(bytes: number[], key: string): string {
  if (BYTE_STRING_FIELDS.has(key)) return decodeFixedString(bytes);
  if (UUID_FIELDS.has(key) && bytes.length === 16) return requestIdToString(bytes);
  return Buffer.from(bytes).toString("hex");
}

// ------------------------------------------------------------------ instructions

function resolveAccountKeys(message: VersionedMessage | Message, loaded?: LoadedAddresses): (PublicKey | undefined)[] {
  try {
    const keys = message.getAccountKeys(loaded ? { accountKeysFromLookups: loaded } : undefined);
    const out: PublicKey[] = [];
    for (let i = 0; i < keys.length; i++) out.push(keys.get(i)!);
    return out;
  } catch {
    // v0 message whose lookup tables we don't have: only static keys are known.
    return [...message.staticAccountKeys];
  }
}

/** Decode every top-level instruction addressed to `programId` with the RELAY IDL. */
export function decodeRelayInstructions(
  message: VersionedMessage | Message,
  programId: PublicKey,
  loaded?: LoadedAddresses,
): DecodedRelayInstruction[] {
  const keys = resolveAccountKeys(message, loaded);
  const out: DecodedRelayInstruction[] = [];
  const ixs: MessageCompiledInstruction[] = message.compiledInstructions;
  ixs.forEach((ix, index) => {
    const pid = keys[ix.programIdIndex];
    if (!pid || !pid.equals(programId)) return;
    let decoded: { name: string; data: object } | null = null;
    try {
      decoded = coder.instruction.decode(Buffer.from(ix.data));
    } catch {
      decoded = null;
    }
    const name = decoded?.name ?? "unknown";
    const idlIx = (idl.instructions ?? []).find((i) => i.name === name);
    const accounts: Record<string, string | undefined> = {};
    (idlIx?.accounts ?? []).forEach((acc, i) => {
      const keyIndex = ix.accountKeyIndexes[i];
      if (keyIndex === undefined) return;
      accounts[(acc as { name: string }).name] = keys[keyIndex]?.toBase58();
    });
    out.push({ index, name, accounts, args: (toJson(decoded?.data ?? {}) as Record<string, unknown>) ?? {} });
  });
  return out;
}

/** Does the message contain at least one top-level instruction for `programId`? */
export function hasProgramInstruction(message: VersionedMessage | Message, programId: PublicKey): boolean {
  const keys = message.staticAccountKeys; // program ids are always static keys
  return message.compiledInstructions.some((ix) => keys[ix.programIdIndex]?.equals(programId));
}

// ------------------------------------------------------------------ events

export function parseRelayEvents(logs: string[], programId: PublicKey): DecodedEvent[] {
  const parser = new EventParser(programId, coder);
  const out: DecodedEvent[] = [];
  try {
    for (const ev of parser.parseLogs(logs)) {
      out.push({ name: ev.name, data: toJson(ev.data) as Record<string, unknown> });
    }
  } catch {
    // Malformed / truncated logs: keep what was parsed.
  }
  return out;
}

const field = (data: Record<string, unknown>, snake: string): unknown => {
  const camel = snake.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());
  return data[snake] ?? data[camel];
};

// ------------------------------------------------------------------ transactions

/**
 * Turn a fetched transaction into an indexed row. Returns null if no top-level instruction
 * targets RELAY Core (e.g. the program only appears as a passive account).
 */
export function parseRelayTransaction(signature: string, tx: RpcTransaction, programId: PublicKey): ChainTransaction | null {
  const message = tx.transaction.message;
  const ixs = decodeRelayInstructions(message, programId, tx.meta?.loadedAddresses);
  if (ixs.length === 0) return null;

  const err = tx.meta?.err ?? null;
  const logs = tx.meta?.logMessages ?? [];
  const success = err === null;

  // Prefer the instruction that failed (if it is a RELAY one), else the first RELAY instruction.
  const failedIndex = (err as { InstructionError?: [number, unknown] } | null)?.InstructionError?.[0];
  const primary = ixs.find((i) => i.index === failedIndex) ?? ixs[0];

  // A rejected transaction reverts entirely; any "Program data:" lines it logged before failing
  // describe effects that never happened, so events are only kept for successful transactions.
  const events = success ? parseRelayEvents(logs, programId) : [];

  const fromEvents = (name: string): string | null => {
    for (const e of events) {
      const v = field(e.data, name);
      if (typeof v === "string") return v;
    }
    return null;
  };

  const executionAccount = primary.accounts["execution_account"] ?? fromEvents("execution_account");
  const agent =
    fromEvents("agent") ??
    primary.accounts["agent"] ??
    (typeof primary.args["agent"] === "string" ? (primary.args["agent"] as string) : null);

  let errorCode: number | null = null;
  let errorName: string | null = null;
  let errorMessage: string | null = null;
  if (!success) {
    const info = decodeRelayError(err, logs);
    errorCode = info.code ?? null;
    errorName = info.name;
    errorMessage = info.message;
  }

  return {
    signature,
    slot: tx.slot,
    blockTime: tx.blockTime ?? null,
    executionAccount: executionAccount ?? null,
    agent: agent ?? null,
    instruction: primary.name,
    success,
    errorCode,
    errorName,
    errorMessage,
    events,
    logs,
    indexedAt: new Date(),
  };
}

// ------------------------------------------------------------------ webhook events

const EVENT_TYPES: Record<string, string> = {
  TransferExecuted: "transfer.executed",
  CircuitBreakerTripped: "breaker.tripped",
  CircuitBreakerConfigured: "breaker.configured",
  ExecutionRequested: "request.created",
  ExecutionRequestResolved: "request.resolved",
  AgentRevocation: "agent.revoked",
  AgentAuthorized: "agent.authorized",
  AgentUpdated: "agent.updated",
  PolicyConfigured: "policy.configured",
  AllowlistChanged: "allowlist.changed",
  AssetRegistered: "asset.registered",
  Deposited: "vault.deposited",
  Withdrawn: "vault.withdrawn",
  ExecutionAccountCreated: "account.created",
  GuardianUpdated: "account.guardian_updated",
  OwnershipTransferProposed: "account.ownership_proposed",
  OwnershipTransferred: "account.ownership_transferred",
  TransactionRecordClosed: "record.closed",
};

/** Map an on-chain event to a webhook event type. */
export function webhookTypeForEvent(e: DecodedEvent): string {
  if (e.name === "AccountStatusChanged") return field(e.data, "suspended") ? "account.suspended" : "account.reactivated";
  return (
    EVENT_TYPES[e.name] ??
    `event.${e.name.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase()}`
  );
}

const REJECTION_TYPES: Record<string, string> = {
  execute_transfer: "transfer.rejected",
  request_transfer: "request.rejected",
};

export const ALL_WEBHOOK_EVENT_TYPES = [
  ...new Set([
    ...Object.values(EVENT_TYPES),
    "account.suspended",
    "account.reactivated",
    "transfer.rejected",
    "request.rejected",
    "transaction.failed",
    "execution.confirmed",
    "execution.failed",
    "execution.expired",
  ]),
].sort();

/** Webhook events produced by one indexed transaction. Ids are deterministic (`<sig>:<n>`). */
export function deriveWebhookEvents(tx: ChainTransaction, cluster: Cluster): WebhookEvent[] {
  const base = {
    signature: tx.signature,
    slot: tx.slot,
    block_time: tx.blockTime,
    execution_account: tx.executionAccount,
    agent: tx.agent,
    instruction: tx.instruction,
    explorer_url: explorerTx(tx.signature, cluster),
  };
  const createdAt = new Date();
  if (!tx.success) {
    const type = REJECTION_TYPES[tx.instruction ?? ""] ?? "transaction.failed";
    return [
      {
        id: `${tx.signature}:rejected`,
        type,
        executionAccount: tx.executionAccount,
        createdAt,
        payload: {
          ...base,
          success: false,
          error: { code: tx.errorCode, name: tx.errorName, message: tx.errorMessage },
        },
      },
    ];
  }
  return tx.events.map((e, i) => ({
    id: `${tx.signature}:${i}`,
    type: webhookTypeForEvent(e),
    executionAccount: (field(e.data, "execution_account") as string | undefined) ?? tx.executionAccount,
    createdAt,
    payload: { ...base, success: true, event: e },
  }));
}
