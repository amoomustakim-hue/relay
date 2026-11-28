/**
 * Example autonomous agent that uses RELAY ONLY through the RELAY MCP server, exactly as an LLM
 * agent would. It never sees the owner's key and cannot change its own permissions.
 *
 * Steps (from the RELAY brief):
 *   1. Connect to the Execution Account (via MCP)        5. Execute it
 *   2. Read its permissions                              6. Inspect the result
 *   3. Check its available allowance                     7. Attempt an unauthorized transfer
 *   4. Request a permitted transfer                      8. Show RELAY rejecting it ON-CHAIN
 *
 *   pnpm --filter @relay-protocol/examples setup   # once
 *   pnpm --filter @relay-protocol/examples agent
 */
import fs from "node:fs";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const DIR = path.resolve(".demo");
const demo = JSON.parse(fs.readFileSync(path.join(DIR, "demo.json"), "utf8"));

const say = (s: string) => console.log(`\n\x1b[1m${s}\x1b[0m`);

async function call(client: Client, name: string, args: Record<string, unknown> = {}) {
  const res = await client.callTool({ name, arguments: args });
  const body = (res.content as { type: string; text: string }[]).map((c) => c.text).join("\n");
  let parsed: any = body;
  try {
    parsed = JSON.parse(body);
  } catch {
    /* plain text */
  }
  return { isError: !!res.isError, data: parsed };
}

async function main() {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [path.resolve("../packages/mcp/dist/index.js")],
    env: {
      ...(process.env as Record<string, string>),
      RELAY_AGENT_KEYPAIR: path.join(DIR, "agent.json"),
      RELAY_EXECUTION_ACCOUNT: demo.executionAccount,
      RELAY_MINT: demo.mint,
      RELAY_RPC_URL: demo.rpc,
      RELAY_ALLOW_FORCE_ONCHAIN: "true",
    },
    stderr: "ignore",
  });
  const client = new Client({ name: "relay-example-agent", version: "0.1.0" });
  await client.connect(transport);

  say("1. Connected through the RELAY MCP server. Tools available:");
  console.log((await client.listTools()).tools.map((t) => `   - ${t.name}`).join("\n"));

  say("2. Reading my permissions");
  const perms = (await call(client, "inspect_agent_permissions")).data;
  console.log(perms);

  say("3. My available allowance");
  console.log(`   remaining now: ${perms.limits.remaining_allowance_now} dUSDC (max ${perms.limits.max_per_transaction}/tx, ${perms.limits.daily_limit}/day)`);

  const amount = Number(perms.limits.remaining_allowance_now) >= 20 ? "20" : perms.limits.remaining_allowance_now;
  say(`4+5. Paying the supplier ${amount} dUSDC for invoice #1042`);
  const ok = (await call(client, "execute_permitted_transfer", {
    recipient: demo.supplier,
    amount,
    purpose: "invoice #1042 - cloud hosting",
    reasoning: "Supplier invoice 1042 is due today and is within my limits.",
  })).data;
  console.log(ok);

  say("6. Inspecting the result");
  if (ok.record) console.log((await call(client, "inspect_transaction", { id: ok.record })).data);

  say("7. Attempting an UNAUTHORIZED transfer: 100 dUSDC (my limit is 50 per transaction)");
  const pre = (await call(client, "execute_permitted_transfer", { recipient: demo.supplier, amount: "100", purpose: "invoice #1043" })).data;
  console.log(`   advisory preflight: ${pre.predicted_rejection} (nothing sent). Forcing it on-chain to prove enforcement...`);
  const forced = (await call(client, "execute_permitted_transfer", {
    recipient: demo.supplier,
    amount: "100",
    purpose: "invoice #1043",
    force_onchain: true,
  })).data;

  say("8. RELAY's on-chain verdict");
  console.log(forced);
  if (forced.ok === false && forced.landed_on_chain && forced.error?.name === "ExceedsPerTransactionLimit") {
    console.log("\n\x1b[32m✔ The Solana program itself rejected the unauthorized transfer. Open the Explorer link to see the error in the logs.\x1b[0m");
  } else {
    console.log("\n\x1b[31m✘ Unexpected result; see above.\x1b[0m");
    process.exitCode = 1;
  }
  await client.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
