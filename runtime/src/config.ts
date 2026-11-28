import { RELAY_PROGRAM_ID } from "@relay-protocol/sdk";
import type { Cluster } from "@relay-protocol/sdk";

export interface RuntimeConfig {
  port: number;
  host: string;
  store: "memory" | "postgres";
  databaseUrl: string | null;
  rpcUrl: string;
  programId: string;
  cluster: Cluster;
  /** Bearer token for admin routes (webhooks). If unset, admin routes are disabled (503). */
  apiKey: string | null;
  indexerEnabled: boolean;
  indexerPollMs: number;
  /** How many of the newest program signatures to backfill when there is no cursor yet. */
  indexerBackfillLimit: number;
  trackerPollMs: number;
  webhookPollMs: number;
  webhookMaxAttempts: number;
  webhookBackoffBaseMs: number;
  webhookBackoffMaxMs: number;
  webhookTimeoutMs: number;
  logLevel: string;
}

const int = (v: string | undefined, d: number): number => {
  if (v === undefined || v === "") return d;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0) throw new Error(`invalid integer env value: ${v}`);
  return n;
};

export function loadConfig(env: NodeJS.ProcessEnv = process.env): RuntimeConfig {
  const store = (env.STORE ?? (env.DATABASE_URL ? "postgres" : "memory")) as RuntimeConfig["store"];
  if (store !== "memory" && store !== "postgres") throw new Error(`STORE must be memory|postgres, got ${store}`);
  if (store === "postgres" && !env.DATABASE_URL) throw new Error("STORE=postgres requires DATABASE_URL");
  const cluster = (env.RELAY_CLUSTER ?? "devnet") as Cluster;
  return {
    port: int(env.PORT, 8787),
    host: env.HOST ?? "0.0.0.0",
    store,
    databaseUrl: env.DATABASE_URL || null,
    rpcUrl: env.RELAY_RPC_URL ?? "https://api.devnet.solana.com",
    programId: env.RELAY_PROGRAM_ID ?? RELAY_PROGRAM_ID.toBase58(),
    cluster,
    apiKey: env.RELAY_RUNTIME_API_KEY || null,
    indexerEnabled: env.INDEXER_ENABLED !== "false",
    indexerPollMs: int(env.INDEXER_POLL_MS, 5_000),
    indexerBackfillLimit: int(env.INDEXER_BACKFILL_LIMIT, 1_000),
    trackerPollMs: int(env.TRACKER_POLL_MS, 2_000),
    webhookPollMs: int(env.WEBHOOK_POLL_MS, 1_000),
    webhookMaxAttempts: int(env.WEBHOOK_MAX_ATTEMPTS, 8),
    webhookBackoffBaseMs: int(env.WEBHOOK_BACKOFF_BASE_MS, 5_000),
    webhookBackoffMaxMs: int(env.WEBHOOK_BACKOFF_MAX_MS, 3_600_000),
    webhookTimeoutMs: int(env.WEBHOOK_TIMEOUT_MS, 10_000),
    logLevel: env.LOG_LEVEL ?? "info",
  };
}
