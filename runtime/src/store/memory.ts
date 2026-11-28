import { randomUUID } from "node:crypto";

import type {
  ChainTransaction,
  DeliveryJob,
  DeliveryResult,
  Execution,
  ExecutionPatch,
  NewExecution,
  Webhook,
  WebhookDelivery,
  WebhookEvent,
} from "../types.js";
import { TERMINAL_STATUSES } from "../types.js";
import { ActivityQuery, NewWebhook, Store, webhookMatches } from "./store.js";

const clone = <T>(v: T): T => structuredClone(v);

/** Newest first: slot desc, then signature desc (stable tiebreak within a slot). */
export function compareActivity(a: { slot: number; signature: string }, b: { slot: number; signature: string }): number {
  if (a.slot !== b.slot) return b.slot - a.slot;
  return a.signature < b.signature ? 1 : a.signature > b.signature ? -1 : 0;
}

/** In-process store. Not durable; for tests and quick local runs only. */
export class MemoryStore implements Store {
  readonly kind = "memory" as const;
  private executions = new Map<string, Execution>();
  private executionsByKey = new Map<string, string>();
  private chain = new Map<string, ChainTransaction>();
  private cursors = new Map<string, string>();
  private webhooks = new Map<string, Webhook>();
  private events = new Map<string, WebhookEvent>();
  private deliveries = new Map<string, WebhookDelivery>();

  async ping(): Promise<boolean> {
    return true;
  }
  async close(): Promise<void> {}

  async insertExecution(e: NewExecution): Promise<{ execution: Execution; created: boolean }> {
    const existingId = this.executionsByKey.get(e.idempotencyKey);
    if (existingId) return { execution: clone(this.executions.get(existingId)!), created: false };
    const now = new Date();
    const row: Execution = { ...e, createdAt: now, updatedAt: now };
    this.executions.set(row.id, row);
    this.executionsByKey.set(row.idempotencyKey, row.id);
    return { execution: clone(row), created: true };
  }

  async getExecution(id: string): Promise<Execution | null> {
    const e = this.executions.get(id);
    return e ? clone(e) : null;
  }

  async updateExecution(id: string, patch: ExecutionPatch): Promise<Execution | null> {
    const e = this.executions.get(id);
    if (!e) return null;
    Object.assign(e, patch, { updatedAt: new Date() });
    return clone(e);
  }

  async listActiveExecutions(limit: number): Promise<Execution[]> {
    return [...this.executions.values()]
      .filter((e) => !TERMINAL_STATUSES.includes(e.status))
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
      .slice(0, limit)
      .map(clone);
  }

  async recordChainTransaction(tx: ChainTransaction, events: WebhookEvent[]): Promise<boolean> {
    if (this.chain.has(tx.signature)) return false;
    this.chain.set(tx.signature, clone(tx));
    for (const ev of events) await this.enqueueEvent(ev);
    return true;
  }

  async hasChainTransaction(signature: string): Promise<boolean> {
    return this.chain.has(signature);
  }

  async getChainTransaction(signature: string): Promise<ChainTransaction | null> {
    const t = this.chain.get(signature);
    return t ? clone(t) : null;
  }

  async listAccountActivity(executionAccount: string, q: ActivityQuery): Promise<ChainTransaction[]> {
    let rows = [...this.chain.values()].filter((t) => t.executionAccount === executionAccount).sort(compareActivity);
    if (q.before) {
      const pivot = this.chain.get(q.before);
      if (!pivot) return [];
      rows = rows.filter((t) => compareActivity(pivot, t) < 0);
    }
    return rows.slice(0, q.limit).map(clone);
  }

  async getCursor(name: string): Promise<string | null> {
    return this.cursors.get(name) ?? null;
  }
  async setCursor(name: string, value: string): Promise<void> {
    this.cursors.set(name, value);
  }

  async createWebhook(w: NewWebhook): Promise<Webhook> {
    const row: Webhook = { id: randomUUID(), ...w, active: true, createdAt: new Date() };
    this.webhooks.set(row.id, row);
    return clone(row);
  }
  async listWebhooks(): Promise<Webhook[]> {
    return [...this.webhooks.values()].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime()).map(clone);
  }
  async getWebhook(id: string): Promise<Webhook | null> {
    const w = this.webhooks.get(id);
    return w ? clone(w) : null;
  }
  async deleteWebhook(id: string): Promise<boolean> {
    if (!this.webhooks.delete(id)) return false;
    for (const [did, d] of this.deliveries) if (d.webhookId === id) this.deliveries.delete(did);
    return true;
  }

  async enqueueEvent(event: WebhookEvent): Promise<void> {
    if (this.events.has(event.id)) return;
    this.events.set(event.id, clone(event));
    const now = new Date();
    for (const w of this.webhooks.values()) {
      if (!webhookMatches(w, event)) continue;
      const d: WebhookDelivery = {
        id: randomUUID(),
        webhookId: w.id,
        eventId: event.id,
        attempt: 0,
        status: "pending",
        nextAttemptAt: now,
        lastError: null,
        lastStatusCode: null,
        createdAt: now,
        updatedAt: now,
      };
      this.deliveries.set(d.id, d);
    }
  }

  async claimDueDeliveries(now: Date, limit: number, leaseMs: number): Promise<DeliveryJob[]> {
    const due = [...this.deliveries.values()]
      .filter((d) => d.status === "pending" && d.nextAttemptAt.getTime() <= now.getTime())
      .sort((a, b) => a.nextAttemptAt.getTime() - b.nextAttemptAt.getTime())
      .slice(0, limit);
    const jobs: DeliveryJob[] = [];
    for (const d of due) {
      const webhook = this.webhooks.get(d.webhookId);
      const event = this.events.get(d.eventId);
      if (!webhook || !event) continue;
      d.nextAttemptAt = new Date(now.getTime() + leaseMs);
      jobs.push({ delivery: clone(d), webhook: clone(webhook), event: clone(event) });
    }
    return jobs;
  }

  async completeDelivery(id: string, r: DeliveryResult): Promise<void> {
    const d = this.deliveries.get(id);
    if (!d) return;
    Object.assign(d, r, { updatedAt: new Date() });
  }

  async listDeliveries(webhookId: string, limit: number): Promise<WebhookDelivery[]> {
    return [...this.deliveries.values()]
      .filter((d) => d.webhookId === webhookId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, limit)
      .map(clone);
  }
}
