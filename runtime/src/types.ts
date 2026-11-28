/** Lifecycle of a submitted execution. See README "Execution lifecycle". */
export type ExecutionStatus = "received" | "submitted" | "confirmed" | "failed" | "expired";

export const TERMINAL_STATUSES: readonly ExecutionStatus[] = ["confirmed", "failed", "expired"];

export interface Execution {
  id: string;
  idempotencyKey: string;
  /** sha256 (hex) of the raw signed transaction bytes; used to detect key reuse with a different payload. */
  payloadHash: string;
  /** The signed transaction, base64. Kept so the tracker can rebroadcast until the blockhash expires. */
  transaction: string;
  /** First signature of the transaction (known before submission). */
  signature: string;
  recentBlockhash: string;
  /** Optional, supplied by the client; otherwise expiry is checked with `isBlockhashValid`. */
  lastValidBlockHeight: number | null;
  status: ExecutionStatus;
  /** true once the transaction is known to have landed in a block (success or on-chain failure). */
  landed: boolean;
  slot: number | null;
  errorCode: number | null;
  errorName: string | null;
  errorMessage: string | null;
  executionAccount: string | null;
  submitAttempts: number;
  lastError: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export type NewExecution = Omit<Execution, "createdAt" | "updatedAt">;
export type ExecutionPatch = Partial<
  Pick<
    Execution,
    | "status"
    | "landed"
    | "slot"
    | "errorCode"
    | "errorName"
    | "errorMessage"
    | "submitAttempts"
    | "lastError"
  >
>;

/** A decoded Anchor event, JSON-safe (pubkeys base58, integers as decimal strings). */
export interface DecodedEvent {
  name: string;
  data: Record<string, unknown>;
}

/** One indexed transaction that invoked RELAY Core, successful OR rejected on-chain. */
export interface ChainTransaction {
  signature: string;
  slot: number;
  blockTime: number | null;
  executionAccount: string | null;
  agent: string | null;
  /** IDL name of the (first, or failing) top-level RELAY instruction, e.g. "execute_transfer". */
  instruction: string | null;
  success: boolean;
  errorCode: number | null;
  errorName: string | null;
  errorMessage: string | null;
  /** Events emitted by RELAY Core. Always empty for failed transactions (their effects were reverted). */
  events: DecodedEvent[];
  logs: string[];
  indexedAt: Date;
}

export interface Webhook {
  id: string;
  url: string;
  secret: string;
  /** Event types to deliver, or ["*"] for all. */
  events: string[];
  /** Optional: only deliver events for this Execution Account. */
  executionAccount: string | null;
  active: boolean;
  createdAt: Date;
}

export interface WebhookEvent {
  /** Deterministic id (e.g. `<signature>:<n>`), so receivers can de-duplicate at-least-once deliveries. */
  id: string;
  type: string;
  executionAccount: string | null;
  payload: Record<string, unknown>;
  createdAt: Date;
}

export type DeliveryStatus = "pending" | "delivered" | "failed";

export interface WebhookDelivery {
  id: string;
  webhookId: string;
  eventId: string;
  /** Number of attempts made so far. */
  attempt: number;
  status: DeliveryStatus;
  nextAttemptAt: Date;
  lastError: string | null;
  lastStatusCode: number | null;
  createdAt: Date;
  updatedAt: Date;
}

/** What the dispatcher needs to perform one delivery attempt. */
export interface DeliveryJob {
  delivery: WebhookDelivery;
  webhook: Webhook;
  event: WebhookEvent;
}

export interface DeliveryResult {
  status: DeliveryStatus;
  attempt: number;
  nextAttemptAt: Date;
  lastError: string | null;
  lastStatusCode: number | null;
}
