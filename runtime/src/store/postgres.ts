import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import pg from "pg";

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
import { ActivityQuery, NewWebhook, Store } from "./store.js";

/** `runtime/migrations`, resolved from `dist/src/store/postgres.js`. */
export const DEFAULT_MIGRATIONS_DIR = fileURLToPath(new URL("../../../migrations/", import.meta.url));

/** Apply `*.sql` files in lexical order, each once, each in its own transaction. Returns applied names. */
export async function runMigrations(pool: pg.Pool, dir = DEFAULT_MIGRATIONS_DIR): Promise<string[]> {
  const client = await pool.connect();
  try {
    // Serialize concurrent migrators (e.g. several replicas starting at once).
    await client.query("SELECT pg_advisory_lock(7262291)");
    await client.query(
      "CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())",
    );
    const done = new Set((await client.query<{ name: string }>("SELECT name FROM schema_migrations")).rows.map((r) => r.name));
    const files = (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort();
    const applied: string[] = [];
    for (const f of files) {
      if (done.has(f)) continue;
      const sql = await readFile(join(dir, f), "utf8");
      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query("INSERT INTO schema_migrations (name) VALUES ($1)", [f]);
        await client.query("COMMIT");
        applied.push(f);
      } catch (e) {
        await client.query("ROLLBACK");
        throw new Error(`migration ${f} failed: ${(e as Error).message}`);
      }
    }
    return applied;
  } finally {
    await client.query("SELECT pg_advisory_unlock(7262291)").catch(() => {});
    client.release();
  }
}

const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

function rowToExecution(r: Record<string, any>): Execution {
  return {
    id: r.id,
    idempotencyKey: r.idempotency_key,
    payloadHash: r.payload_hash,
    transaction: r.transaction,
    signature: r.signature,
    recentBlockhash: r.recent_blockhash,
    lastValidBlockHeight: num(r.last_valid_block_height),
    status: r.status,
    landed: r.landed,
    slot: num(r.slot),
    errorCode: r.error_code,
    errorName: r.error_name,
    errorMessage: r.error_message,
    executionAccount: r.execution_account,
    submitAttempts: r.submit_attempts,
    lastError: r.last_error,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function rowToChainTx(r: Record<string, any>): ChainTransaction {
  return {
    signature: r.signature,
    slot: Number(r.slot),
    blockTime: num(r.block_time),
    executionAccount: r.execution_account,
    agent: r.agent,
    instruction: r.instruction,
    success: r.success,
    errorCode: r.error_code,
    errorName: r.error_name,
    errorMessage: r.error_message,
    events: r.events,
    logs: r.logs,
    indexedAt: r.indexed_at,
  };
}

function rowToWebhook(r: Record<string, any>): Webhook {
  return {
    id: r.id,
    url: r.url,
    secret: r.secret,
    events: r.events,
    executionAccount: r.execution_account,
    active: r.active,
    createdAt: r.created_at,
  };
}

function rowToDelivery(r: Record<string, any>): WebhookDelivery {
  return {
    id: r.id,
    webhookId: r.webhook_id,
    eventId: r.event_id,
    attempt: r.attempt,
    status: r.status,
    nextAttemptAt: r.next_attempt_at,
    lastError: r.last_error,
    lastStatusCode: r.last_status_code,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

const PATCH_COLUMNS: Record<keyof ExecutionPatch, string> = {
  status: "status",
  landed: "landed",
  slot: "slot",
  errorCode: "error_code",
  errorName: "error_name",
  errorMessage: "error_message",
  submitAttempts: "submit_attempts",
  lastError: "last_error",
};

const ENQUEUE_DELIVERIES_SQL = `
  INSERT INTO webhook_deliveries (webhook_id, event_id, status, next_attempt_at)
  SELECT w.id, $1, 'pending', now() FROM webhooks w
  WHERE w.active
    AND (w.execution_account IS NULL OR w.execution_account = $3)
    AND ('*' = ANY(w.events) OR $2 = ANY(w.events))
  ON CONFLICT (webhook_id, event_id) DO NOTHING`;

export class PostgresStore implements Store {
  readonly kind = "postgres" as const;
  readonly pool: pg.Pool;

  constructor(connectionString: string, poolConfig: pg.PoolConfig = {}) {
    this.pool = new pg.Pool({ connectionString, max: 10, ...poolConfig });
  }

  migrate(dir?: string): Promise<string[]> {
    return runMigrations(this.pool, dir);
  }

  async ping(): Promise<boolean> {
    try {
      await this.pool.query("SELECT 1");
      return true;
    } catch {
      return false;
    }
  }

  async close(): Promise<void> {
    await this.pool.end();
  }

  // ---------------------------------------------------------------- executions
  async insertExecution(e: NewExecution): Promise<{ execution: Execution; created: boolean }> {
    const ins = await this.pool.query(
      `INSERT INTO executions (id, idempotency_key, payload_hash, transaction, signature, recent_blockhash,
         last_valid_block_height, status, landed, slot, error_code, error_name, error_message, execution_account,
         submit_attempts, last_error)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
       ON CONFLICT (idempotency_key) DO NOTHING
       RETURNING *`,
      [
        e.id,
        e.idempotencyKey,
        e.payloadHash,
        e.transaction,
        e.signature,
        e.recentBlockhash,
        e.lastValidBlockHeight,
        e.status,
        e.landed,
        e.slot,
        e.errorCode,
        e.errorName,
        e.errorMessage,
        e.executionAccount,
        e.submitAttempts,
        e.lastError,
      ],
    );
    if (ins.rows[0]) return { execution: rowToExecution(ins.rows[0]), created: true };
    const existing = await this.pool.query("SELECT * FROM executions WHERE idempotency_key = $1", [e.idempotencyKey]);
    return { execution: rowToExecution(existing.rows[0]), created: false };
  }

  async getExecution(id: string): Promise<Execution | null> {
    const r = await this.pool.query("SELECT * FROM executions WHERE id = $1", [id]);
    return r.rows[0] ? rowToExecution(r.rows[0]) : null;
  }

  async updateExecution(id: string, patch: ExecutionPatch): Promise<Execution | null> {
    const sets: string[] = [];
    const values: unknown[] = [];
    for (const [k, v] of Object.entries(patch)) {
      const col = PATCH_COLUMNS[k as keyof ExecutionPatch];
      if (!col || v === undefined) continue;
      values.push(v);
      sets.push(`${col} = $${values.length}`);
    }
    values.push(id);
    const r = await this.pool.query(
      `UPDATE executions SET ${[...sets, "updated_at = now()"].join(", ")} WHERE id = $${values.length} RETURNING *`,
      values,
    );
    return r.rows[0] ? rowToExecution(r.rows[0]) : null;
  }

  async listActiveExecutions(limit: number): Promise<Execution[]> {
    const r = await this.pool.query(
      "SELECT * FROM executions WHERE status IN ('received','submitted') ORDER BY created_at ASC LIMIT $1",
      [limit],
    );
    return r.rows.map(rowToExecution);
  }

  // ---------------------------------------------------------------- chain index
  async recordChainTransaction(tx: ChainTransaction, events: WebhookEvent[]): Promise<boolean> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const ins = await client.query(
        `INSERT INTO chain_transactions (signature, slot, block_time, execution_account, agent, instruction, success,
           error_code, error_name, error_message, events, logs, indexed_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12::jsonb,$13)
         ON CONFLICT (signature) DO NOTHING RETURNING signature`,
        [
          tx.signature,
          tx.slot,
          tx.blockTime,
          tx.executionAccount,
          tx.agent,
          tx.instruction,
          tx.success,
          tx.errorCode,
          tx.errorName,
          tx.errorMessage,
          JSON.stringify(tx.events),
          JSON.stringify(tx.logs),
          tx.indexedAt,
        ],
      );
      if (ins.rowCount === 0) {
        await client.query("ROLLBACK");
        return false;
      }
      for (const ev of events) await this.enqueueWith(client, ev);
      await client.query("COMMIT");
      return true;
    } catch (e) {
      await client.query("ROLLBACK").catch(() => {});
      throw e;
    } finally {
      client.release();
    }
  }

  async hasChainTransaction(signature: string): Promise<boolean> {
    const r = await this.pool.query("SELECT 1 FROM chain_transactions WHERE signature = $1", [signature]);
    return (r.rowCount ?? 0) > 0;
  }

  async getChainTransaction(signature: string): Promise<ChainTransaction | null> {
    const r = await this.pool.query("SELECT * FROM chain_transactions WHERE signature = $1", [signature]);
    return r.rows[0] ? rowToChainTx(r.rows[0]) : null;
  }

  async listAccountActivity(executionAccount: string, q: ActivityQuery): Promise<ChainTransaction[]> {
    if (q.before) {
      const r = await this.pool.query(
        `SELECT t.* FROM chain_transactions t, chain_transactions p
         WHERE p.signature = $2 AND t.execution_account = $1 AND (t.slot, t.signature) < (p.slot, p.signature)
         ORDER BY t.slot DESC, t.signature DESC LIMIT $3`,
        [executionAccount, q.before, q.limit],
      );
      return r.rows.map(rowToChainTx);
    }
    const r = await this.pool.query(
      `SELECT * FROM chain_transactions WHERE execution_account = $1 ORDER BY slot DESC, signature DESC LIMIT $2`,
      [executionAccount, q.limit],
    );
    return r.rows.map(rowToChainTx);
  }

  async getCursor(name: string): Promise<string | null> {
    const r = await this.pool.query("SELECT value FROM indexer_cursor WHERE name = $1", [name]);
    return r.rows[0]?.value ?? null;
  }

  async setCursor(name: string, value: string): Promise<void> {
    await this.pool.query(
      `INSERT INTO indexer_cursor (name, value) VALUES ($1, $2)
       ON CONFLICT (name) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
      [name, value],
    );
  }

  // ---------------------------------------------------------------- webhooks
  async createWebhook(w: NewWebhook): Promise<Webhook> {
    const r = await this.pool.query(
      "INSERT INTO webhooks (url, secret, events, execution_account) VALUES ($1,$2,$3,$4) RETURNING *",
      [w.url, w.secret, w.events, w.executionAccount],
    );
    return rowToWebhook(r.rows[0]);
  }

  async listWebhooks(): Promise<Webhook[]> {
    const r = await this.pool.query("SELECT * FROM webhooks ORDER BY created_at ASC");
    return r.rows.map(rowToWebhook);
  }

  async getWebhook(id: string): Promise<Webhook | null> {
    const r = await this.pool.query("SELECT * FROM webhooks WHERE id = $1", [id]);
    return r.rows[0] ? rowToWebhook(r.rows[0]) : null;
  }

  async deleteWebhook(id: string): Promise<boolean> {
    const r = await this.pool.query("DELETE FROM webhooks WHERE id = $1", [id]);
    return (r.rowCount ?? 0) > 0;
  }

  private async enqueueWith(client: pg.PoolClient | pg.Pool, ev: WebhookEvent): Promise<void> {
    await client.query(
      `INSERT INTO webhook_events (id, type, execution_account, payload, created_at)
       VALUES ($1,$2,$3,$4::jsonb,$5) ON CONFLICT (id) DO NOTHING`,
      [ev.id, ev.type, ev.executionAccount, JSON.stringify(ev.payload), ev.createdAt],
    );
    await client.query(ENQUEUE_DELIVERIES_SQL, [ev.id, ev.type, ev.executionAccount]);
  }

  async enqueueEvent(event: WebhookEvent): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await this.enqueueWith(client, event);
      await client.query("COMMIT");
    } catch (e) {
      await client.query("ROLLBACK").catch(() => {});
      throw e;
    } finally {
      client.release();
    }
  }

  async claimDueDeliveries(now: Date, limit: number, leaseMs: number): Promise<DeliveryJob[]> {
    // SKIP LOCKED + lease lets several runtime replicas share the queue safely.
    const r = await this.pool.query(
      `WITH due AS (
         SELECT id FROM webhook_deliveries
         WHERE status = 'pending' AND next_attempt_at <= $1
         ORDER BY next_attempt_at ASC LIMIT $2
         FOR UPDATE SKIP LOCKED
       )
       UPDATE webhook_deliveries d SET next_attempt_at = $1::timestamptz + ($3::text || ' milliseconds')::interval
       FROM due WHERE d.id = due.id
       RETURNING d.*`,
      [now, limit, String(leaseMs)],
    );
    if (r.rows.length === 0) return [];
    const deliveries = r.rows.map(rowToDelivery);
    const hooks = await this.pool.query("SELECT * FROM webhooks WHERE id = ANY($1::uuid[])", [
      [...new Set(deliveries.map((d) => d.webhookId))],
    ]);
    const events = await this.pool.query("SELECT * FROM webhook_events WHERE id = ANY($1::text[])", [
      [...new Set(deliveries.map((d) => d.eventId))],
    ]);
    const hookMap = new Map(hooks.rows.map((h) => [h.id, rowToWebhook(h)]));
    const eventMap = new Map<string, WebhookEvent>(
      events.rows.map((e) => [
        e.id,
        { id: e.id, type: e.type, executionAccount: e.execution_account, payload: e.payload, createdAt: e.created_at },
      ]),
    );
    const jobs: DeliveryJob[] = [];
    for (const d of deliveries) {
      const webhook = hookMap.get(d.webhookId);
      const event = eventMap.get(d.eventId);
      if (webhook && event) jobs.push({ delivery: d, webhook, event });
    }
    return jobs;
  }

  async completeDelivery(id: string, r: DeliveryResult): Promise<void> {
    await this.pool.query(
      `UPDATE webhook_deliveries SET status = $2, attempt = $3, next_attempt_at = $4, last_error = $5,
         last_status_code = $6, updated_at = now() WHERE id = $1`,
      [id, r.status, r.attempt, r.nextAttemptAt, r.lastError, r.lastStatusCode],
    );
  }

  async listDeliveries(webhookId: string, limit: number): Promise<WebhookDelivery[]> {
    const r = await this.pool.query(
      "SELECT * FROM webhook_deliveries WHERE webhook_id = $1 ORDER BY created_at DESC LIMIT $2",
      [webhookId, limit],
    );
    return r.rows.map(rowToDelivery);
  }
}
