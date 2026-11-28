import { timingSafeEqual } from "node:crypto";

import swagger from "@fastify/swagger";
import { explorerTx } from "@relay-protocol/sdk";
import type { Cluster } from "@relay-protocol/sdk";
import { PublicKey } from "@solana/web3.js";
import Fastify, { FastifyInstance, FastifyReply, FastifyRequest, FastifyServerOptions } from "fastify";

import { ApiError, ExecutionService, executionView } from "./executions.js";
import type { Indexer } from "./indexer.js";
import { ALL_WEBHOOK_EVENT_TYPES } from "./parser.js";
import type { Store } from "./store/store.js";
import type { ChainTransaction, Webhook } from "./types.js";
import { generateWebhookSecret } from "./webhooks.js";

export interface AppDeps {
  store: Store;
  executions: ExecutionService;
  cluster: Cluster;
  programId: PublicKey;
  apiKey: string | null;
  indexer?: Indexer | null;
  logger?: FastifyServerOptions["logger"];
}

// ------------------------------------------------------------------ schemas

const PUBKEY = { type: "string", pattern: "^[1-9A-HJ-NP-Za-km-z]{32,44}$" } as const;
const SIGNATURE = { type: "string", pattern: "^[1-9A-HJ-NP-Za-km-z]{64,90}$" } as const;
const UUID = { type: "string", format: "uuid" } as const;
const NULLABLE_STRING = { type: ["string", "null"] } as const;
const NULLABLE_INT = { type: ["integer", "null"] } as const;

const errorSchema = {
  type: "object",
  properties: { error: { type: "string" }, message: { type: "string" } },
  required: ["error", "message"],
} as const;

const relayErrorSchema = {
  type: ["object", "null"],
  properties: { code: NULLABLE_INT, name: NULLABLE_STRING, message: NULLABLE_STRING },
} as const;

const executionSchema = {
  type: "object",
  properties: {
    id: { type: "string" },
    idempotency_key: { type: "string" },
    signature: { type: "string" },
    status: { type: "string", enum: ["received", "submitted", "confirmed", "failed", "expired"] },
    landed: { type: "boolean" },
    slot: NULLABLE_INT,
    execution_account: NULLABLE_STRING,
    error: relayErrorSchema,
    last_error: NULLABLE_STRING,
    submit_attempts: { type: "integer" },
    explorer_url: { type: "string" },
    created_at: { type: "string" },
    updated_at: { type: "string" },
  },
} as const;

const eventSchema = {
  type: "object",
  properties: { name: { type: "string" }, data: { type: "object", additionalProperties: true } },
} as const;

const chainTxProps = {
  signature: { type: "string" },
  slot: { type: "integer" },
  block_time: NULLABLE_INT,
  explorer_url: { type: "string" },
  execution_account: NULLABLE_STRING,
  agent: NULLABLE_STRING,
  instruction: NULLABLE_STRING,
  success: { type: "boolean" },
  status: { type: "string", enum: ["succeeded", "rejected"] },
  error: relayErrorSchema,
  events: { type: "array", items: eventSchema },
} as const;

const chainTxSchema = { type: "object", properties: chainTxProps } as const;
const chainTxDetailSchema = {
  type: "object",
  properties: { ...chainTxProps, logs: { type: "array", items: { type: "string" } }, indexed_at: { type: "string" } },
} as const;

const webhookSchema = {
  type: "object",
  properties: {
    id: { type: "string" },
    url: { type: "string" },
    events: { type: "array", items: { type: "string" } },
    execution_account: NULLABLE_STRING,
    active: { type: "boolean" },
    created_at: { type: "string" },
    secret: { type: "string", description: "Only returned once, on creation." },
  },
} as const;

const deliverySchema = {
  type: "object",
  properties: {
    id: { type: "string" },
    event_id: { type: "string" },
    attempt: { type: "integer" },
    status: { type: "string" },
    next_attempt_at: { type: "string" },
    last_error: NULLABLE_STRING,
    last_status_code: NULLABLE_INT,
    created_at: { type: "string" },
    updated_at: { type: "string" },
  },
} as const;

// ------------------------------------------------------------------ views

export function chainTxView(t: ChainTransaction, cluster: Cluster, withLogs = false) {
  return {
    signature: t.signature,
    slot: t.slot,
    block_time: t.blockTime,
    explorer_url: explorerTx(t.signature, cluster),
    execution_account: t.executionAccount,
    agent: t.agent,
    instruction: t.instruction,
    success: t.success,
    status: t.success ? "succeeded" : "rejected",
    error: t.success ? null : { code: t.errorCode, name: t.errorName, message: t.errorMessage },
    events: t.events,
    ...(withLogs ? { logs: t.logs, indexed_at: new Date(t.indexedAt).toISOString() } : {}),
  };
}

function webhookView(w: Webhook, includeSecret = false) {
  return {
    id: w.id,
    url: w.url,
    events: w.events,
    execution_account: w.executionAccount,
    active: w.active,
    created_at: new Date(w.createdAt).toISOString(),
    ...(includeSecret ? { secret: w.secret } : {}),
  };
}

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

// ------------------------------------------------------------------ app

export async function buildApp(deps: AppDeps): Promise<FastifyInstance> {
  const app = Fastify({
    logger: deps.logger ?? false,
    bodyLimit: 64 * 1024,
    ajv: { customOptions: { removeAdditional: false } },
  });
  const { store, executions, cluster } = deps;

  // CORS for READ routes only, so RELAY Studio (a static site) can show indexed activity.
  // Write/admin routes stay same-origin. RELAY_CORS_ORIGINS: comma-separated origins, default "*".
  const corsOrigins = (process.env.RELAY_CORS_ORIGINS ?? "*").split(",").map((s) => s.trim()).filter(Boolean);
  app.addHook("onRequest", async (req, reply) => {
    if (req.method !== "GET" && req.method !== "OPTIONS") return;
    const origin = req.headers.origin;
    const allow = corsOrigins.includes("*") ? "*" : origin && corsOrigins.includes(origin) ? origin : null;
    if (!allow) return;
    reply.header("access-control-allow-origin", allow);
    reply.header("vary", "origin");
    if (req.method === "OPTIONS") {
      reply.header("access-control-allow-methods", "GET");
      reply.header("access-control-allow-headers", "accept, content-type");
      return reply.status(204).send();
    }
  });

  await app.register(swagger, {
    openapi: {
      info: {
        title: "RELAY Runtime",
        version: "0.1.0",
        description:
          "Off-chain coordination for RELAY Core: submission, indexing, webhooks. Never an authority for permissions; " +
          "the on-chain program is.",
      },
      components: { securitySchemes: { bearer: { type: "http", scheme: "bearer" } } },
    },
  });

  app.setErrorHandler((err: Error & { statusCode?: number; validation?: unknown; code?: string }, _req, reply) => {
    if (err instanceof ApiError) return reply.status(err.statusCode).send({ error: err.code, message: err.message });
    if (err.validation) return reply.status(400).send({ error: "validation_error", message: err.message });
    const status = err.statusCode && err.statusCode >= 400 && err.statusCode < 500 ? err.statusCode : 500;
    if (status === 500) app.log.error(err);
    return reply
      .status(status)
      .send({ error: status === 500 ? "internal_error" : (err.code ?? "bad_request"), message: status === 500 ? "internal error" : err.message });
  });

  const requireAdmin = async (req: FastifyRequest, reply: FastifyReply) => {
    if (!deps.apiKey) {
      return reply.status(503).send({ error: "admin_disabled", message: "RELAY_RUNTIME_API_KEY is not configured" });
    }
    const h = req.headers.authorization ?? "";
    const token = h.startsWith("Bearer ") ? h.slice(7) : "";
    if (!token || !safeEqual(token, deps.apiKey)) {
      return reply.status(401).send({ error: "unauthorized", message: "missing or invalid bearer token" });
    }
  };

  app.get("/openapi.json", { schema: { hide: true } }, async () => app.swagger());

  app.get(
    "/healthz",
    {
      schema: {
        response: {
          200: {
            type: "object",
            properties: {
              status: { type: "string" },
              store: { type: "string" },
              program_id: { type: "string" },
              cluster: { type: "string" },
              indexer: {
                type: ["object", "null"],
                properties: { last_poll_at: NULLABLE_STRING, last_error: NULLABLE_STRING, cursor: NULLABLE_STRING },
              },
            },
          },
          503: errorSchema,
        },
      },
    },
    async (_req, reply) => {
      if (!(await store.ping())) return reply.status(503).send({ error: "store_unavailable", message: "store ping failed" });
      const idx = deps.indexer;
      return {
        status: "ok",
        store: store.kind,
        program_id: deps.programId.toBase58(),
        cluster,
        indexer: idx
          ? {
              last_poll_at: idx.lastPollAt?.toISOString() ?? null,
              last_error: idx.lastError,
              cursor: await store.getCursor(idx.cursorName),
            }
          : null,
      };
    },
  );

  // ---------------------------------------------------------------- executions
  app.post<{ Body: { transaction: string; last_valid_block_height?: number }; Headers: { "idempotency-key": string } }>(
    "/v1/executions",
    {
      schema: {
        summary: "Submit an agent-signed transaction",
        description:
          "Relays an ALREADY-SIGNED transaction containing a RELAY instruction. Idempotent per Idempotency-Key: the same " +
          "key with the same bytes returns the existing execution (200); a different payload returns 409. This is not " +
          "exactly-once settlement: re-signing after `expired` is safe because RELAY consumes the agent nonce on-chain.",
        headers: {
          type: "object",
          properties: { "idempotency-key": { type: "string", minLength: 1, maxLength: 255, pattern: "^[\\x21-\\x7E]+$" } },
          required: ["idempotency-key"],
        },
        body: {
          type: "object",
          additionalProperties: false,
          required: ["transaction"],
          properties: {
            transaction: { type: "string", minLength: 4, maxLength: 4096, description: "base64 serialized signed transaction" },
            last_valid_block_height: {
              type: "integer",
              minimum: 0,
              description: "Optional; from getLatestBlockhash. Without it expiry is checked with isBlockhashValid.",
            },
          },
        },
        response: { 200: executionSchema, 202: executionSchema, 400: errorSchema, 409: errorSchema, 422: errorSchema },
      },
    },
    async (req, reply) => {
      const { execution, created } = await executions.submit({
        idempotencyKey: req.headers["idempotency-key"],
        transaction: req.body.transaction,
        lastValidBlockHeight: req.body.last_valid_block_height ?? null,
      });
      return reply.status(created ? 202 : 200).send(executionView(execution, cluster));
    },
  );

  app.get<{ Params: { id: string } }>(
    "/v1/executions/:id",
    {
      schema: {
        params: { type: "object", properties: { id: UUID }, required: ["id"] },
        response: { 200: executionSchema, 404: errorSchema },
      },
    },
    async (req, reply) => {
      const e = await store.getExecution(req.params.id);
      if (!e) return reply.status(404).send({ error: "not_found", message: "execution not found" });
      return executionView(e, cluster);
    },
  );

  // ---------------------------------------------------------------- chain index reads
  app.get<{ Params: { executionAccount: string }; Querystring: { limit: number; before?: string } }>(
    "/v1/accounts/:executionAccount/activity",
    {
      schema: {
        summary: "Indexed RELAY transactions for an Execution Account, newest first, including on-chain rejections",
        params: { type: "object", properties: { executionAccount: PUBKEY }, required: ["executionAccount"] },
        querystring: {
          type: "object",
          additionalProperties: false,
          properties: { limit: { type: "integer", minimum: 1, maximum: 100, default: 25 }, before: SIGNATURE },
        },
        response: {
          200: {
            type: "object",
            properties: {
              execution_account: { type: "string" },
              source: { type: "string" },
              items: { type: "array", items: chainTxSchema },
              next_before: NULLABLE_STRING,
            },
          },
          400: errorSchema,
        },
      },
    },
    async (req) => {
      const items = await store.listAccountActivity(req.params.executionAccount, {
        limit: req.query.limit,
        before: req.query.before,
      });
      return {
        execution_account: req.params.executionAccount,
        source: "runtime-index",
        items: items.map((t) => chainTxView(t, cluster)),
        next_before: items.length === req.query.limit ? items[items.length - 1].signature : null,
      };
    },
  );

  app.get<{ Params: { signature: string } }>(
    "/v1/transactions/:signature",
    {
      schema: {
        params: { type: "object", properties: { signature: SIGNATURE }, required: ["signature"] },
        response: { 200: chainTxDetailSchema, 404: errorSchema },
      },
    },
    async (req, reply) => {
      const t = await store.getChainTransaction(req.params.signature);
      if (!t) return reply.status(404).send({ error: "not_found", message: "transaction not indexed" });
      return chainTxView(t, cluster, true);
    },
  );

  // ---------------------------------------------------------------- webhooks (admin)
  app.post<{ Body: { url: string; events?: string[]; execution_account?: string; secret?: string } }>(
    "/v1/webhooks",
    {
      preHandler: requireAdmin,
      schema: {
        security: [{ bearer: [] }],
        body: {
          type: "object",
          additionalProperties: false,
          required: ["url"],
          properties: {
            url: { type: "string", format: "uri", pattern: "^https?://", maxLength: 2048 },
            events: {
              type: "array",
              minItems: 1,
              maxItems: 64,
              uniqueItems: true,
              items: { type: "string", enum: ["*", ...ALL_WEBHOOK_EVENT_TYPES] },
              default: ["*"],
            },
            execution_account: PUBKEY,
            secret: { type: "string", minLength: 16, maxLength: 256 },
          },
        },
        response: { 201: webhookSchema, 400: errorSchema, 401: errorSchema, 503: errorSchema },
      },
    },
    async (req, reply) => {
      const w = await store.createWebhook({
        url: req.body.url,
        secret: req.body.secret ?? generateWebhookSecret(),
        events: req.body.events ?? ["*"],
        executionAccount: req.body.execution_account ?? null,
      });
      return reply.status(201).send(webhookView(w, true));
    },
  );

  app.get(
    "/v1/webhooks",
    {
      preHandler: requireAdmin,
      schema: {
        security: [{ bearer: [] }],
        response: {
          200: { type: "object", properties: { items: { type: "array", items: webhookSchema } } },
          401: errorSchema,
          503: errorSchema,
        },
      },
    },
    async () => ({ items: (await store.listWebhooks()).map((w) => webhookView(w)) }),
  );

  app.get<{ Params: { id: string } }>(
    "/v1/webhooks/:id/deliveries",
    {
      preHandler: requireAdmin,
      schema: {
        security: [{ bearer: [] }],
        params: { type: "object", properties: { id: UUID }, required: ["id"] },
        response: {
          200: { type: "object", properties: { items: { type: "array", items: deliverySchema } } },
          401: errorSchema,
          404: errorSchema,
          503: errorSchema,
        },
      },
    },
    async (req, reply) => {
      if (!(await store.getWebhook(req.params.id))) return reply.status(404).send({ error: "not_found", message: "webhook not found" });
      const items = await store.listDeliveries(req.params.id, 100);
      return {
        items: items.map((d) => ({
          id: d.id,
          event_id: d.eventId,
          attempt: d.attempt,
          status: d.status,
          next_attempt_at: new Date(d.nextAttemptAt).toISOString(),
          last_error: d.lastError,
          last_status_code: d.lastStatusCode,
          created_at: new Date(d.createdAt).toISOString(),
          updated_at: new Date(d.updatedAt).toISOString(),
        })),
      };
    },
  );

  app.delete<{ Params: { id: string } }>(
    "/v1/webhooks/:id",
    {
      preHandler: requireAdmin,
      schema: {
        security: [{ bearer: [] }],
        params: { type: "object", properties: { id: UUID }, required: ["id"] },
        response: { 204: { type: "null" }, 401: errorSchema, 404: errorSchema, 503: errorSchema },
      },
    },
    async (req, reply) => {
      if (!(await store.deleteWebhook(req.params.id))) {
        return reply.status(404).send({ error: "not_found", message: "webhook not found" });
      }
      return reply.status(204).send();
    },
  );

  return app;
}
