import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { CliError } from "./errors.js";
import { CLUSTERS, CliCluster, parseCluster, parsePubkey } from "./parse.js";

export const CONFIG_FILE = "relay.config.json";
export const DEFAULT_KEYPAIR = "~/.config/solana/id.json";

export interface RelayConfig {
  rpc?: string;
  keypair?: string;
  cluster?: CliCluster;
  executionAccount?: string;
  mint?: string;
}

export interface GlobalOptions {
  rpc?: string;
  keypair?: string;
  cluster?: string;
  json?: boolean;
}

export interface Settings {
  rpc: string;
  keypairPath: string;
  cluster: CliCluster;
  json: boolean;
  config: RelayConfig;
  configPath: string | null;
}

export const CLUSTER_RPC: Record<CliCluster, string> = {
  devnet: "https://api.devnet.solana.com",
  localnet: "http://127.0.0.1:8899",
  "mainnet-beta": "https://api.mainnet-beta.solana.com",
};

export function expandHome(p: string): string {
  if (p === "~") return os.homedir();
  if (p.startsWith("~/") || p.startsWith("~\\")) return path.join(os.homedir(), p.slice(2));
  return p;
}

/** Guess the cluster from an RPC URL (used when only --rpc is given). */
export function inferCluster(rpc: string): CliCluster | undefined {
  if (/devnet/i.test(rpc)) return "devnet";
  if (/mainnet/i.test(rpc)) return "mainnet-beta";
  if (/localhost|127\.0\.0\.1|\[::1\]/.test(rpc)) return "localnet";
  return undefined;
}

/** Load and validate relay.config.json from `dir`. Returns an empty config if the file does not exist. */
export function loadConfig(dir = process.cwd()): { config: RelayConfig; path: string | null } {
  const file = path.join(dir, CONFIG_FILE);
  if (!fs.existsSync(file)) return { config: {}, path: null };
  let raw: unknown;
  try {
    raw = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (e) {
    throw new CliError(`${file} is not valid JSON: ${(e as Error).message}`, "Fix the file or recreate it with `relay init --force`.");
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new CliError(`${file} must contain a JSON object.`);
  const r = raw as Record<string, unknown>;
  const config: RelayConfig = {};
  const str = (k: string): string | undefined => {
    if (r[k] === undefined || r[k] === null) return undefined;
    if (typeof r[k] !== "string") throw new CliError(`${file}: "${k}" must be a string.`);
    return r[k] as string;
  };
  config.rpc = str("rpc");
  config.keypair = str("keypair");
  const cluster = str("cluster");
  if (cluster !== undefined) {
    try {
      config.cluster = parseCluster(cluster);
    } catch {
      throw new CliError(`${file}: "cluster" must be one of ${CLUSTERS.join(", ")} (got "${cluster}").`);
    }
  }
  config.executionAccount = str("executionAccount");
  if (config.executionAccount) parsePubkey(config.executionAccount, `${CONFIG_FILE} executionAccount`);
  config.mint = str("mint");
  if (config.mint) parsePubkey(config.mint, `${CONFIG_FILE} mint`);
  for (const k of Object.keys(config) as (keyof RelayConfig)[]) if (config[k] === undefined) delete config[k];
  return { config, path: file };
}

/**
 * Precedence: command-line flag > relay.config.json > built-in default.
 * `--cluster` on the command line picks that cluster's public RPC unless `--rpc` is also given.
 */
export function resolveSettings(opts: GlobalOptions, loaded: { config: RelayConfig; path: string | null }): Settings {
  const { config } = loaded;
  const flagCluster = opts.cluster ? parseCluster(opts.cluster) : undefined;
  const rpc = opts.rpc ?? (flagCluster ? CLUSTER_RPC[flagCluster] : (config.rpc ?? CLUSTER_RPC[config.cluster ?? "devnet"]));
  const cluster = flagCluster ?? (opts.rpc ? inferCluster(opts.rpc) : undefined) ?? config.cluster ?? inferCluster(rpc) ?? "devnet";
  return {
    rpc,
    keypairPath: path.resolve(expandHome(opts.keypair ?? config.keypair ?? DEFAULT_KEYPAIR)),
    cluster,
    json: !!opts.json,
    config,
    configPath: loaded.path,
  };
}

export function writeConfig(dir: string, config: RelayConfig, force: boolean): string {
  const file = path.join(dir, CONFIG_FILE);
  if (fs.existsSync(file) && !force)
    throw new CliError(`${file} already exists.`, "Re-run with --force to overwrite it.");
  fs.writeFileSync(file, JSON.stringify(config, null, 2) + "\n");
  return file;
}
