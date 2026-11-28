import { createHash, randomUUID } from "node:crypto";

import { ed25519 } from "@noble/curves/ed25519";
import { decodeRelayError, explorerTx } from "@relay-protocol/sdk";
import type { Cluster } from "@relay-protocol/sdk";
import { PublicKey, VersionedTransaction } from "@solana/web3.js";
import bs58 from "bs58";

import { Logger, silentLogger } from "./indexer.js";
import { decodeRelayInstructions, hasProgramInstruction } from "./parser.js";
import type { RelayRpc } from "./rpc.js";
import type { Store } from "./store/store.js";
import type { Execution, ExecutionPatch } from "./types.js";

/** An error that maps to an HTTP response. */
export class ApiError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export interface InspectedTransaction {
  raw: Buffer;
  signature: string;
  recentBlockhash: string;
  executionAccount: string | null;
  payloadHash: string;
}

const BASE64_RE = /^[A-Za-z0-9+/]+={0,2}$/;

/**
 * Validate a client-supplied transaction: it must deserialize (legacy or v0), carry a valid
 * signature from every required signer, and contain at least one top-level RELAY instruction.
 * The runtime never signs or modifies it.
 */
export function inspectTransaction(base64: string, programId: PublicKey): InspectedTransaction {
  if (!BASE64_RE.test(base64)) throw new ApiError(400, "invalid_transaction", "transaction must be base64");
  const raw = Buffer.from(base64, "base64");
  let tx: VersionedTransaction;
  try {
    tx = VersionedTransaction.deserialize(raw);
  } catch (e) {
    throw new ApiError(400, "invalid_transaction", `transaction does not deserialize: ${(e as Error).message}`);
  }
  const message = tx.message;
  if (!hasProgramInstruction(message, programId)) {
    throw new ApiError(
      422,
      "not_relay_transaction",
      `transaction contains no instruction for the RELAY program ${programId.toBase58()}`,
    );
  }
  const required = message.header.numRequiredSignatures;
  if (tx.signatures.length < required || required === 0) {
    throw new ApiError(400, "unsigned_transaction", "transaction is missing required signatures");
  }
  const msgBytes = message.serialize();
  for (let i = 0; i < required; i++) {
    const sig = tx.signatures[i];
    if (!sig || sig.every((b) => b === 0)) {
      throw new ApiError(400, "unsigned_transaction", `signature ${i} (${message.staticAccountKeys[i].toBase58()}) is missing`);
    }
    let ok = false;
    try {
      ok = ed25519.verify(sig, msgBytes, message.staticAccountKeys[i].toBytes());
    } catch {
      ok = false;
    }
    if (!ok) {
      throw new ApiError(400, "invalid_signature", `signature ${i} (${message.staticAccountKeys[i].toBase58()}) does not verify`);
    }
  }
  const ixs = decodeRelayInstructions(message, programId);
  return {
    raw,
    signature: bs58.encode(tx.signatures[0]),
    recentBlockhash: message.recentBlockhash,
    executionAccount: ixs.find((i) => i.accounts["execution_account"])?.accounts["execution_account"] ?? null,
    payloadHash: createHash("sha256").update(raw).digest("hex"),
  };
}

function sendErrorLogs(e: unknown): string[] | undefined {
  const any = e as { logs?: string[]; transactionLogs?: string[]; transactionError?: { logs?: string[] } };
  return any?.logs ?? any?.transactionLogs ?? any?.transactionError?.logs ?? undefined;
}

export interface ExecutionServiceOptions {
  store: Store;
  rpc: RelayRpc;
  programId: PublicKey;
  cluster: Cluster;
  logger?: Logger;
}

export interface SubmitInput {
  idempotencyKey: string;
  transaction: string;
  lastValidBlockHeight?: number | null;
}

/**
 * Submits agent-signed transactions and tracks them to a terminal state.
 *
 * Semantics: at-most-once *acceptance* per Idempotency-Key, NOT exactly-once settlement. A
 * submitted transaction may land, fail on-chain, or expire. Re-submitting a re-signed transaction
 * after expiry is safe because RELAY Core consumes the agent's nonce on-chain: if the original
 * somehow landed, the retry fails with InvalidNonce instead of paying twice.
 */
export class ExecutionService {
  private readonly store: Store;
  private readonly rpc: RelayRpc;
  private readonly programId: PublicKey;
  private readonly cluster: Cluster;
  private readonly log: Logger;
  private timer: NodeJS.Timeout | null = null;
  private running: Promise<unknown> | null = null;
  private stopped = false;

  constructor(o: ExecutionServiceOptions) {
    this.store = o.store;
    this.rpc = o.rpc;
    this.programId = o.programId;
    this.cluster = o.cluster;
    this.log = o.logger ?? silentLogger;
  }

  async submit(input: SubmitInput): Promise<{ execution: Execution; created: boolean }> {
    const t = inspectTransaction(input.transaction, this.programId);
    const { execution, created } = await this.store.insertExecution({
      id: randomUUID(),
      idempotencyKey: input.idempotencyKey,
      payloadHash: t.payloadHash,
      transaction: input.transaction,
      signature: t.signature,
      recentBlockhash: t.recentBlockhash,
      lastValidBlockHeight: input.lastValidBlockHeight ?? null,
      status: "received",
      landed: false,
      slot: null,
      errorCode: null,
      errorName: null,
      errorMessage: null,
      executionAccount: t.executionAccount,
      submitAttempts: 0,
      lastError: null,
    });
    if (!created) {
      if (execution.payloadHash !== t.payloadHash) {
        throw new ApiError(409, "idempotency_conflict", "Idempotency-Key was already used with a different transaction");
      }
      return { execution, created: false };
    }
    const sent = await this.send(execution, false);
    return { execution: sent, created: true };
  }

  /** Send (or rebroadcast) the stored bytes. Never throws for RPC errors; records them instead. */
  private async send(e: Execution, skipPreflight: boolean): Promise<Execution> {
    const raw = Buffer.from(e.transaction, "base64");
    try {
      await this.rpc.sendRawTransaction(raw, { skipPreflight, preflightCommitment: "confirmed", maxRetries: 2 });
      return this.update(e, { status: "submitted", submitAttempts: e.submitAttempts + 1, lastError: null });
    } catch (err) {
      const message = (err as Error)?.message ?? String(err);
      if (/already been processed/i.test(message)) {
        return this.update(e, { status: "submitted", submitAttempts: e.submitAttempts + 1, lastError: null });
      }
      if (/simulation failed/i.test(message)) {
        // Preflight rejected it (e.g. RELAY policy error). It did not land; it cannot succeed as-is.
        const info = decodeRelayError(err, sendErrorLogs(err));
        return this.finish(e, {
          status: "failed",
          landed: false,
          errorCode: info.code ?? null,
          errorName: info.name,
          errorMessage: info.message,
          submitAttempts: e.submitAttempts + 1,
          lastError: message.slice(0, 2000),
        });
      }
      // Transport/RPC error: keep the current state; the tracker retries until the blockhash expires.
      this.log.warn({ execution: e.id, err: message }, "execution: send failed, will retry");
      return this.update(e, { submitAttempts: e.submitAttempts + 1, lastError: message.slice(0, 2000) });
    }
  }

  private async update(e: Execution, patch: ExecutionPatch): Promise<Execution> {
    return (await this.store.updateExecution(e.id, patch)) ?? { ...e, ...patch };
  }

  private async finish(e: Execution, patch: ExecutionPatch): Promise<Execution> {
    const updated = await this.update(e, patch);
    await this.store.enqueueEvent({
      id: `execution:${e.id}:${updated.status}`,
      type: `execution.${updated.status}`,
      executionAccount: updated.executionAccount,
      createdAt: new Date(),
      payload: executionView(updated, this.cluster) as unknown as Record<string, unknown>,
    });
    return updated;
  }

  private async lookupStatus(signature: string) {
    const r = await this.rpc.getSignatureStatuses([signature], { searchTransactionHistory: true });
    return r.value[0] ?? null;
  }

  private async blockhashExpired(e: Execution): Promise<boolean> {
    if (e.lastValidBlockHeight !== null) {
      const height = await this.rpc.getBlockHeight("confirmed");
      return height > e.lastValidBlockHeight;
    }
    const valid = await this.rpc.isBlockhashValid(e.recentBlockhash, { commitment: "confirmed" });
    return !valid.value;
  }

  /** Advance one non-terminal execution. */
  async check(e: Execution): Promise<Execution> {
    const st = await this.lookupStatus(e.signature);
    if (st) {
      if (st.confirmationStatus !== "confirmed" && st.confirmationStatus !== "finalized") return e; // processed only
      if (st.err) {
        const info = decodeRelayError(st.err, null);
        return this.finish(e, {
          status: "failed",
          landed: true,
          slot: st.slot,
          errorCode: info.code ?? null,
          errorName: info.name,
          errorMessage: info.message,
        });
      }
      return this.finish(e, { status: "confirmed", landed: true, slot: st.slot, lastError: null });
    }
    if (await this.blockhashExpired(e)) {
      // Close the race where it landed between the two calls.
      const again = await this.lookupStatus(e.signature);
      if (again) return e;
      return this.finish(e, { status: "expired", lastError: "blockhash expired before the transaction was found" });
    }
    // Still valid and not seen: (re)broadcast. Same bytes, same signature, so this is idempotent.
    return this.send(e, e.status === "submitted");
  }

  async tick(limit = 100): Promise<number> {
    const active = await this.store.listActiveExecutions(limit);
    for (const e of active) {
      try {
        await this.check(e);
      } catch (err) {
        this.log.warn({ execution: e.id, err: (err as Error).message }, "execution: status check failed");
      }
    }
    return active.length;
  }

  start(intervalMs: number): void {
    this.stopped = false;
    const loop = async () => {
      try {
        this.running = this.tick();
        await this.running;
      } catch (err) {
        this.log.error({ err: (err as Error).message }, "execution tracker failed");
      } finally {
        this.running = null;
        if (!this.stopped) this.timer = setTimeout(loop, intervalMs);
      }
    };
    this.timer = setTimeout(loop, intervalMs);
  }

  async stop(): Promise<void> {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    await this.running?.catch(() => {});
  }
}

export interface ExecutionView {
  id: string;
  idempotency_key: string;
  signature: string;
  status: Execution["status"];
  landed: boolean;
  slot: number | null;
  execution_account: string | null;
  error: { code: number | null; name: string | null; message: string | null } | null;
  last_error: string | null;
  submit_attempts: number;
  explorer_url: string;
  created_at: string;
  updated_at: string;
}

export function executionView(e: Execution, cluster: Cluster): ExecutionView {
  return {
    id: e.id,
    idempotency_key: e.idempotencyKey,
    signature: e.signature,
    status: e.status,
    landed: e.landed,
    slot: e.slot,
    execution_account: e.executionAccount,
    error: e.errorName ? { code: e.errorCode, name: e.errorName, message: e.errorMessage } : null,
    last_error: e.lastError,
    submit_attempts: e.submitAttempts,
    explorer_url: explorerTx(e.signature, cluster),
    created_at: new Date(e.createdAt).toISOString(),
    updated_at: new Date(e.updatedAt).toISOString(),
  };
}
