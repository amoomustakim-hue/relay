import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

import { Logger, silentLogger } from "./indexer.js";
import type { Store } from "./store/store.js";
import type { DeliveryJob, DeliveryResult } from "./types.js";

export const SIGNATURE_HEADER = "x-relay-signature";

export function generateWebhookSecret(): string {
  return `whsec_${randomBytes(32).toString("hex")}`;
}

/** `X-Relay-Signature: t=<unix seconds>,v1=<hex HMAC-SHA256(secret, "<t>.<body>")>` */
export function signWebhookPayload(secret: string, body: string, timestamp: number): string {
  const v1 = createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
  return `t=${timestamp},v1=${v1}`;
}

/**
 * Receiver-side verification helper (also used in tests). Rejects signatures older than
 * `toleranceSeconds` to limit replay.
 */
export function verifyWebhookSignature(
  secret: string,
  body: string,
  header: string,
  nowSeconds = Math.floor(Date.now() / 1000),
  toleranceSeconds = 300,
): boolean {
  const parts = Object.fromEntries(
    header.split(",").map((p) => {
      const i = p.indexOf("=");
      return [p.slice(0, i).trim(), p.slice(i + 1).trim()];
    }),
  );
  const t = Number(parts.t);
  if (!Number.isFinite(t) || !parts.v1) return false;
  if (Math.abs(nowSeconds - t) > toleranceSeconds) return false;
  const expected = Buffer.from(signWebhookPayload(secret, body, t).split("v1=")[1], "hex");
  const given = Buffer.from(parts.v1, "hex");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Delay before attempt `attempt + 1`, after `attempt` failed attempts (1-based). */
export function backoffDelayMs(attempt: number, baseMs: number, maxMs: number): number {
  return Math.min(maxMs, baseMs * 2 ** Math.max(0, attempt - 1));
}

export type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal }) => Promise<{ status: number }>;

export interface DispatcherOptions {
  store: Store;
  fetch?: FetchLike;
  maxAttempts?: number;
  backoffBaseMs?: number;
  backoffMaxMs?: number;
  timeoutMs?: number;
  batchSize?: number;
  /** How long a claimed delivery is leased before another worker may retry it. */
  leaseMs?: number;
  now?: () => Date;
  logger?: Logger;
}

/**
 * Delivers webhook events with at-least-once semantics: a delivery is retried with exponential
 * backoff until a 2xx response or `maxAttempts`, after which it is marked `failed`. A receiver may
 * see the same event id more than once (timeouts, crashes between send and bookkeeping) and must
 * de-duplicate on `X-Relay-Event-Id`.
 */
export class WebhookDispatcher {
  private readonly store: Store;
  private readonly fetch: FetchLike;
  readonly maxAttempts: number;
  private readonly baseMs: number;
  private readonly maxMs: number;
  private readonly timeoutMs: number;
  private readonly batchSize: number;
  private readonly leaseMs: number;
  private readonly now: () => Date;
  private readonly log: Logger;
  private timer: NodeJS.Timeout | null = null;
  private running: Promise<unknown> | null = null;
  private stopped = false;

  constructor(o: DispatcherOptions) {
    this.store = o.store;
    this.fetch = o.fetch ?? ((url, init) => fetch(url, init));
    this.maxAttempts = o.maxAttempts ?? 8;
    this.baseMs = o.backoffBaseMs ?? 5_000;
    this.maxMs = o.backoffMaxMs ?? 3_600_000;
    this.timeoutMs = o.timeoutMs ?? 10_000;
    this.batchSize = o.batchSize ?? 25;
    this.leaseMs = o.leaseMs ?? Math.max(60_000, this.timeoutMs * 3);
    this.now = o.now ?? (() => new Date());
    this.log = o.logger ?? silentLogger;
  }

  async deliver(job: DeliveryJob): Promise<DeliveryResult> {
    const body = JSON.stringify({
      id: job.event.id,
      type: job.event.type,
      created_at: job.event.createdAt.toISOString(),
      data: job.event.payload,
    });
    const attempt = job.delivery.attempt + 1;
    const ts = Math.floor(this.now().getTime() / 1000);
    let lastError: string | null = null;
    let lastStatusCode: number | null = null;
    try {
      const res = await this.fetch(job.webhook.url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "user-agent": "relay-runtime-webhooks/0.1",
          "x-relay-signature": signWebhookPayload(job.webhook.secret, body, ts),
          "x-relay-event-id": job.event.id,
          "x-relay-event-type": job.event.type,
          "x-relay-delivery-id": job.delivery.id,
          "x-relay-delivery-attempt": String(attempt),
        },
        body,
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      lastStatusCode = res.status;
      if (res.status >= 200 && res.status < 300) {
        return { status: "delivered", attempt, nextAttemptAt: this.now(), lastError: null, lastStatusCode };
      }
      lastError = `HTTP ${res.status}`;
    } catch (e) {
      lastError = (e as Error).message || String(e);
    }
    if (attempt >= this.maxAttempts) {
      return { status: "failed", attempt, nextAttemptAt: this.now(), lastError, lastStatusCode };
    }
    const next = new Date(this.now().getTime() + backoffDelayMs(attempt, this.baseMs, this.maxMs));
    return { status: "pending", attempt, nextAttemptAt: next, lastError, lastStatusCode };
  }

  /** Claim and attempt every due delivery once. Returns the number of attempts made. */
  async processDue(): Promise<number> {
    const jobs = await this.store.claimDueDeliveries(this.now(), this.batchSize, this.leaseMs);
    await Promise.all(
      jobs.map(async (job) => {
        const result = await this.deliver(job);
        await this.store.completeDelivery(job.delivery.id, result);
        if (result.status === "failed") {
          this.log.warn({ delivery: job.delivery.id, webhook: job.webhook.id, err: result.lastError }, "webhook: giving up");
        }
      }),
    );
    return jobs.length;
  }

  start(intervalMs: number): void {
    this.stopped = false;
    const tick = async () => {
      try {
        this.running = this.processDue();
        await this.running;
      } catch (e) {
        this.log.error({ err: (e as Error).message }, "webhook: dispatch pass failed");
      } finally {
        this.running = null;
        if (!this.stopped) this.timer = setTimeout(tick, intervalMs);
      }
    };
    this.timer = setTimeout(tick, intervalMs);
  }

  async stop(): Promise<void> {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    await this.running?.catch(() => {});
  }
}
