import { test } from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { Keypair } from "@solana/web3.js";
import { createRelayMcpServer, toJson } from "../dist/server.js";

async function connect() {
  const server = createRelayMcpServer({
    rpcUrl: "http://127.0.0.1:1", // never contacted by these tests
    cluster: "devnet",
    agent: Keypair.generate(),
    allowForceOnchain: false,
  });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test", version: "0" });
  await Promise.all([server.connect(a), client.connect(b)]);
  return client;
}

test("exposes exactly the documented, restricted tool set", async () => {
  const client = await connect();
  const names = (await client.listTools()).tools.map((t) => t.name).sort();
  assert.deepEqual(names, [
    "check_request_status",
    "create_execution_request",
    "execute_permitted_transfer",
    "get_account_balance",
    "inspect_agent_permissions",
    "inspect_execution_account",
    "inspect_transaction",
    "list_execution_accounts",
    "list_transactions",
    "revoke_agent",
  ]);
  // No tool can sign arbitrary transactions, export keys or change policy.
  for (const n of names) assert.doesNotMatch(n, /sign|key|withdraw|policy|approve_request|authorize/);
  await client.close();
});

test("transfer tools require a purpose and a decimal amount", async () => {
  const client = await connect();
  const tool = (await client.listTools()).tools.find((t) => t.name === "execute_permitted_transfer");
  assert.ok(tool.inputSchema.required.includes("purpose"));
  assert.ok(tool.inputSchema.required.includes("amount"));
  const bad = await client.callTool({
    name: "execute_permitted_transfer",
    arguments: { recipient: Keypair.generate().publicKey.toBase58(), amount: "-5", purpose: "x" },
  });
  assert.equal(bad.isError, true);
  await client.close();
});

test("revoke_agent demands explicit confirmation", async () => {
  const client = await connect();
  const res = await client.callTool({ name: "revoke_agent", arguments: { execution_account: Keypair.generate().publicKey.toBase58() } });
  assert.equal(res.isError, true);
  await client.close();
});

test("toJson serializes bigint", () => {
  assert.equal(toJson({ a: 5n }), '{\n  "a": "5"\n}');
});
