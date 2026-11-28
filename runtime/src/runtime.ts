import { Connection, PublicKey } from "@solana/web3.js";
import type { FastifyInstance } from "fastify";

import { buildApp } from "./app.js";
import type { RuntimeConfig } from "./config.js";
import { ExecutionService } from "./executions.js";
import { Indexer, Logger, silentLogger } from "./indexer.js";
import type { RelayRpc } from "./rpc.js";
import { MemoryStore } from "./store/memory.js";
import { PostgresStore } from "./store/postgres.js";
import type { Store } from "./store/store.js";
import { WebhookDispatcher } from "./webhooks.js";

export interface Runtime {
  app: FastifyInstance;
  store: Store;
  indexer: Indexer;
  executions: ExecutionService;
  dispatcher: WebhookDispatcher;
  start(): Promise<string>;
  stop(): Promise<void>;
}

/** Create the configured store; Postgres migrations are applied on startup. */
export async function createStore(config: RuntimeConfig): Promise<Store> {
  if (config.store === "postgres") {
    const s = new PostgresStore(config.databaseUrl!);
    await s.migrate();
    return s;
  }
  return new MemoryStore();
}

/** Wire store, RPC, indexer, execution tracker, webhook dispatcher and HTTP app from config. */
export async function createRuntime(
  config: RuntimeConfig,
  overrides: { store?: Store; rpc?: RelayRpc; logger?: boolean } = {},
): Promise<Runtime> {
  const store = overrides.store ?? (await createStore(config));
  const rpc = overrides.rpc ?? (new Connection(config.rpcUrl, "confirmed") as unknown as RelayRpc);
  const programId = new PublicKey(config.programId);

  // Workers log through Fastify's logger once the app exists.
  let target: Logger = silentLogger;
  const log: Logger = {
    info: (o, m) => target.info(o, m),
    warn: (o, m) => target.warn(o, m),
    error: (o, m) => target.error(o, m),
  };

  const indexer = new Indexer({
    store,
    rpc,
    programId,
    cluster: config.cluster,
    backfillLimit: config.indexerBackfillLimit,
    logger: log,
  });
  const executions = new ExecutionService({ store, rpc, programId, cluster: config.cluster, logger: log });
  const dispatcher = new WebhookDispatcher({
    store,
    maxAttempts: config.webhookMaxAttempts,
    backoffBaseMs: config.webhookBackoffBaseMs,
    backoffMaxMs: config.webhookBackoffMaxMs,
    timeoutMs: config.webhookTimeoutMs,
    logger: log,
  });
  const app = await buildApp({
    store,
    executions,
    cluster: config.cluster,
    programId,
    apiKey: config.apiKey,
    indexer,
    logger: overrides.logger === false ? false : { level: config.logLevel },
  });
  target = app.log as unknown as Logger;

  return {
    app,
    store,
    indexer,
    executions,
    dispatcher,
    async start() {
      const address = await app.listen({ port: config.port, host: config.host });
      if (config.indexerEnabled) indexer.start(config.indexerPollMs);
      executions.start(config.trackerPollMs);
      dispatcher.start(config.webhookPollMs);
      return address;
    },
    async stop() {
      await Promise.all([indexer.stop(), executions.stop(), dispatcher.stop()]);
      await app.close();
      await store.close();
    },
  };
}
