import type { Cluster } from "@relay-protocol/sdk";
import type { ConfirmedSignatureInfo, PublicKey } from "@solana/web3.js";

import { deriveWebhookEvents, parseRelayTransaction } from "./parser.js";
import type { RelayRpc } from "./rpc.js";
import type { Store } from "./store/store.js";
import type { ChainTransaction } from "./types.js";

export interface Logger {
  info(obj: unknown, msg?: string): void;
  warn(obj: unknown, msg?: string): void;
  error(obj: unknown, msg?: string): void;
}

export const silentLogger: Logger = { info() {}, warn() {}, error() {} };

export interface IndexerOptions {
  store: Store;
  rpc: RelayRpc;
  programId: PublicKey;
  cluster: Cluster;
  /** Newest N program signatures to backfill when no cursor exists yet. */
  backfillLimit?: number;
  pageSize?: number;
  logger?: Logger;
}

export type IndexResult =
  | { status: "indexed"; tx: ChainTransaction }
  | { status: "exists" }
  | { status: "not_found" }
  | { status: "not_relay" };

/**
 * Polls `getSignaturesForAddress(programId)` from a stored cursor, fetches each transaction,
 * decodes it with the RELAY IDL and stores it, including transactions the program REJECTED
 * (they only exist as failed transactions, so this index is what makes them visible).
 * Idempotent on signature; webhook events are enqueued in the same store write.
 */
export class Indexer {
  private readonly store: Store;
  private readonly rpc: RelayRpc;
  private readonly programId: PublicKey;
  private readonly cluster: Cluster;
  private readonly backfillLimit: number;
  private readonly pageSize: number;
  private readonly log: Logger;
  private timer: NodeJS.Timeout | null = null;
  private running: Promise<unknown> | null = null;
  private stopped = false;
  lastPollAt: Date | null = null;
  lastError: string | null = null;

  constructor(o: IndexerOptions) {
    this.store = o.store;
    this.rpc = o.rpc;
    this.programId = o.programId;
    this.cluster = o.cluster;
    this.backfillLimit = o.backfillLimit ?? 1_000;
    this.pageSize = Math.min(o.pageSize ?? 1_000, 1_000);
    this.log = o.logger ?? silentLogger;
  }

  get cursorName(): string {
    return `program:${this.programId.toBase58()}`;
  }

  /** Fetch, parse and store one transaction. Safe to call repeatedly. */
  async indexSignature(signature: string): Promise<IndexResult> {
    if (await this.store.hasChainTransaction(signature)) return { status: "exists" };
    const raw = await this.rpc.getTransaction(signature, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
    if (!raw) return { status: "not_found" };
    const tx = parseRelayTransaction(signature, raw, this.programId);
    if (!tx) return { status: "not_relay" };
    const inserted = await this.store.recordChainTransaction(tx, deriveWebhookEvents(tx, this.cluster));
    return inserted ? { status: "indexed", tx } : { status: "exists" };
  }

  /** Collect signatures newer than the cursor, oldest first. */
  private async newSignatures(cursor: string | null): Promise<ConfirmedSignatureInfo[]> {
    const out: ConfirmedSignatureInfo[] = [];
    let before: string | undefined;
    for (;;) {
      const limit = cursor ? this.pageSize : Math.min(this.pageSize, this.backfillLimit - out.length);
      if (limit <= 0) break;
      const page = await this.rpc.getSignaturesForAddress(
        this.programId,
        { until: cursor ?? undefined, before, limit },
        "confirmed",
      );
      out.push(...page);
      if (page.length < limit) break;
      before = page[page.length - 1].signature;
    }
    return out.reverse();
  }

  /** One polling pass. Advances the cursor only past transactions that were stored (or skipped as non-RELAY). */
  async pollOnce(): Promise<{ seen: number; indexed: number }> {
    const cursor = await this.store.getCursor(this.cursorName);
    const sigs = await this.newSignatures(cursor);
    let indexed = 0;
    for (const s of sigs) {
      const r = await this.indexSignature(s.signature);
      if (r.status === "not_found") {
        // Not yet available at `confirmed` from this RPC node; retry on the next pass.
        this.log.warn({ signature: s.signature }, "indexer: transaction not yet available, will retry");
        break;
      }
      if (r.status === "indexed") indexed++;
      await this.store.setCursor(this.cursorName, s.signature);
    }
    this.lastPollAt = new Date();
    if (indexed > 0) this.log.info({ indexed, seen: sigs.length }, "indexer: stored transactions");
    return { seen: sigs.length, indexed };
  }

  start(intervalMs: number): void {
    this.stopped = false;
    const tick = async () => {
      try {
        this.running = this.pollOnce();
        await this.running;
        this.lastError = null;
      } catch (e) {
        this.lastError = (e as Error).message;
        this.log.error({ err: this.lastError }, "indexer: poll failed");
      } finally {
        this.running = null;
        if (!this.stopped) this.timer = setTimeout(tick, intervalMs);
      }
    };
    this.timer = setTimeout(tick, 0);
  }

  async stop(): Promise<void> {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    await this.running?.catch(() => {});
  }
}
