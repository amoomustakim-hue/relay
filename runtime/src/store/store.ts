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

export interface ActivityQuery {
  limit: number;
  /** Signature cursor: return rows strictly older than this transaction. */
  before?: string;
}

export interface NewWebhook {
  url: string;
  secret: string;
  events: string[];
  executionAccount: string | null;
}

/**
 * Persistence for the runtime. Two implementations: `PostgresStore` (production) and
 * `MemoryStore` (tests and quick local runs). Everything stored here is a cache/index of
 * chain state plus delivery bookkeeping; none of it is an authority for permissions.
 */
export interface Store {
  readonly kind: "memory" | "postgres";
  ping(): Promise<boolean>;
  close(): Promise<void>;

  // ---------------------------------------------------------------- executions
  /**
   * Insert unless the idempotency key already exists. Returns the stored row and whether it was
   * created by this call. Implementations must make this atomic (unique constraint).
   */
  insertExecution(e: NewExecution): Promise<{ execution: Execution; created: boolean }>;
  getExecution(id: string): Promise<Execution | null>;
  updateExecution(id: string, patch: ExecutionPatch): Promise<Execution | null>;
  /** Executions in a non-terminal state (received/submitted), oldest first. */
  listActiveExecutions(limit: number): Promise<Execution[]>;

  // ---------------------------------------------------------------- chain index
  /**
   * Store an indexed transaction and enqueue its webhook events atomically.
   * Idempotent on signature: returns false (and enqueues nothing) if it was already stored.
   */
  recordChainTransaction(tx: ChainTransaction, events: WebhookEvent[]): Promise<boolean>;
  hasChainTransaction(signature: string): Promise<boolean>;
  getChainTransaction(signature: string): Promise<ChainTransaction | null>;
  /** Newest first (slot desc, signature desc). */
  listAccountActivity(executionAccount: string, q: ActivityQuery): Promise<ChainTransaction[]>;
  getCursor(name: string): Promise<string | null>;
  setCursor(name: string, value: string): Promise<void>;

  // ---------------------------------------------------------------- webhooks
  createWebhook(w: NewWebhook): Promise<Webhook>;
  listWebhooks(): Promise<Webhook[]>;
  getWebhook(id: string): Promise<Webhook | null>;
  deleteWebhook(id: string): Promise<boolean>;
  /** Store an event (idempotent on id) and create a pending delivery for every matching active webhook. */
  enqueueEvent(event: WebhookEvent): Promise<void>;
  /**
   * Lease up to `limit` pending deliveries whose next_attempt_at <= now. A leased delivery's
   * next_attempt_at is pushed to now + leaseMs so a crashed worker's job is retried later.
   */
  claimDueDeliveries(now: Date, limit: number, leaseMs: number): Promise<DeliveryJob[]>;
  completeDelivery(id: string, result: DeliveryResult): Promise<void>;
  listDeliveries(webhookId: string, limit: number): Promise<WebhookDelivery[]>;
}

/** Does `webhook` want `event`? */
export function webhookMatches(webhook: Webhook, event: WebhookEvent): boolean {
  if (!webhook.active) return false;
  if (webhook.executionAccount && webhook.executionAccount !== event.executionAccount) return false;
  return webhook.events.includes("*") || webhook.events.includes(event.type);
}
