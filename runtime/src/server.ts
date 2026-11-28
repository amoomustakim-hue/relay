import { loadConfig } from "./config.js";
import { createRuntime } from "./runtime.js";

const config = loadConfig();
const runtime = await createRuntime(config);
const address = await runtime.start();
runtime.app.log.info(
  { store: config.store, rpc: config.rpcUrl, program: config.programId, indexer: config.indexerEnabled },
  `RELAY Runtime listening on ${address}`,
);
if (!config.apiKey) runtime.app.log.warn("RELAY_RUNTIME_API_KEY not set: admin (webhook) routes are disabled");
if (config.store === "memory") runtime.app.log.warn("STORE=memory: nothing is persisted across restarts");

let stopping = false;
const shutdown = async (signal: string) => {
  if (stopping) return;
  stopping = true;
  runtime.app.log.info(`${signal}: shutting down`);
  await runtime.stop();
  process.exit(0);
};
process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
