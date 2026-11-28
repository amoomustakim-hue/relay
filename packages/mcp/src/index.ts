#!/usr/bin/env node
/**
 * relay-mcp: stdio MCP server for RELAY.
 *
 * Environment:
 *   RELAY_AGENT_KEYPAIR      path to the AGENT keypair JSON (required). Never the owner's key.
 *   RELAY_EXECUTION_ACCOUNT  default Execution Account address (optional)
 *   RELAY_MINT               default token mint (optional)
 *   RELAY_RPC_URL            default https://api.devnet.solana.com
 *   RELAY_CLUSTER            devnet | mainnet-beta | testnet | localnet (default devnet)
 *   RELAY_ALLOW_FORCE_ONCHAIN  "true" to allow the demo-only force_onchain flag
 */
import fs from "node:fs";
import os from "node:os";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { PublicKey } from "@solana/web3.js";
import { keypairFromJson, type Cluster } from "@relay-protocol/sdk";
import { createRelayMcpServer } from "./server.js";

function env(name: string): string | undefined {
  const v = process.env[name]?.trim();
  return v ? v : undefined;
}

async function main() {
  const keypairPath = env("RELAY_AGENT_KEYPAIR")?.replace(/^~/, os.homedir());
  if (!keypairPath) {
    console.error("RELAY_AGENT_KEYPAIR is required (path to the agent's keypair JSON).");
    process.exit(1);
  }
  const agent = keypairFromJson(fs.readFileSync(keypairPath, "utf8"));
  const server = createRelayMcpServer({
    rpcUrl: env("RELAY_RPC_URL") ?? "https://api.devnet.solana.com",
    cluster: (env("RELAY_CLUSTER") as Cluster | undefined) ?? "devnet",
    agent,
    defaultExecutionAccount: env("RELAY_EXECUTION_ACCOUNT") ? new PublicKey(env("RELAY_EXECUTION_ACCOUNT")!) : undefined,
    defaultMint: env("RELAY_MINT") ? new PublicKey(env("RELAY_MINT")!) : undefined,
    allowForceOnchain: env("RELAY_ALLOW_FORCE_ONCHAIN") === "true",
  });
  await server.connect(new StdioServerTransport());
  // stdout is the MCP channel: log to stderr only.
  console.error(`relay-mcp ready (agent ${agent.publicKey.toBase58()})`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
