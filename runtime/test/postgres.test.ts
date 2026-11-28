/**
 * PostgresStore integration test. Skipped unless DATABASE_URL is set (CI runs it against postgres:16).
 * Uses a fresh schema so it never touches existing data.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";

import { Keypair } from "@solana/web3.js";
import pg from "pg";

import { Indexer } from "../src/indexer.js";
import { PostgresStore } from "../src/store/postgres.js";
import { fakeSig, fakeTransfer, MockRpc, PROGRAM_ID } from "./helpers.js";

const url = process.env.DATABASE_URL;
const skip = !url && "DATABASE_URL not set";
const schema = `relay_test_${Date.now()}`;
let store: PostgresStore;

before(async () => {
  if (!url) return;
  const admin = new pg.Client({ connectionString: url });
  await admin.connect();
  await admin.query(`CREATE SCHEMA ${schema}`);
  await admin.end();
  store = new PostgresStore(url, { options: `-c search_path=${schema}` });
  assert.deepEqual(await store.migrate(), ["001_init.sql"]);
  assert.deepEqual(await store.migrate(), [], "migrations are applied once");
});

after(async () => {
  if (!url) return;
  await store.pool.query(`DROP SCHEMA ${schema} CASCADE`);
  await store.close();
});

const newExecution = (key: string, hash = "h1") => ({
  id: randomUUID(),
  idempotencyKey: key,
  payloadHash: hash,
  transaction: "AQ==",
  signature: fakeSig(1),
  recentBlockhash: "bh",
  lastValidBlockHeight: 42,
  status: "received" as const,
  landed: false,
  slot: null,
  errorCode: null,
  errorName: null,
  errorMessage: null,
  executionAccount: null,
  submitAttempts: 0,
  lastError: null,
});

test("executions: unique idempotency key, updates, active listing", { skip }, async () => {
  const a = await store.insertExecution(newExecution("pg-k1"));
  assert.equal(a.created, true);
  const b = await store.insertExecution(newExecution("pg-k1", "h2"));
  assert.equal(b.created, false);
  assert.equal(b.execution.id, a.execution.id);
  assert.equal(b.execution.payloadHash, "h1");
  assert.equal(b.execution.lastValidBlockHeight, 42);

  assert.equal((await store.listActiveExecutions(10)).length, 1);
  const u = await store.updateExecution(a.execution.id, { status: "confirmed", landed: true, slot: 99 });
  assert.equal(u!.status, "confirmed");
  assert.equal(u!.slot, 99);
  assert.equal((await store.listActiveExecutions(10)).length, 0);
});

test("chain index + cursor + webhook queue via the indexer", { skip }, async () => {
  const rpc = new MockRpc();
  const indexer = new Indexer({ store, rpc, programId: PROGRAM_ID, cluster: "devnet" });
  const hook = await store.createWebhook({ url: "https://r.test", secret: "y".repeat(20), events: ["transfer.rejected"], executionAccount: null });
  const account = Keypair.generate().publicKey;
  const agent = Keypair.generate();
  const rows = [
    { signature: fakeSig(31), slot: 31, err: { InstructionError: [0, { Custom: 6012 }] } as never },
    { signature: fakeSig(30), slot: 30, err: null },
  ];
  rpc.programSignatures = rows;
  for (const r of rows) rpc.transactions.set(r.signature, fakeTransfer({ ...r, executionAccount: account, agent }));

  assert.deepEqual(await indexer.pollOnce(), { seen: 2, indexed: 2 });
  assert.equal(await store.getCursor(indexer.cursorName), fakeSig(31));
  assert.equal((await indexer.indexSignature(fakeSig(30))).status, "exists");

  const activity = await store.listAccountActivity(account.toBase58(), { limit: 1 });
  assert.equal(activity[0].signature, fakeSig(31));
  assert.equal(activity[0].errorName, "ExceedsPerTransactionLimit");
  const older = await store.listAccountActivity(account.toBase58(), { limit: 10, before: fakeSig(31) });
  assert.deepEqual(older.map((t) => t.slot), [30]);
  assert.equal(older[0].events[0].name, "TransferExecuted");

  const deliveries = await store.listDeliveries(hook.id, 10);
  assert.equal(deliveries.length, 1, "only the matching event type is queued");
  const jobs = await store.claimDueDeliveries(new Date(), 10, 60_000);
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].event.type, "transfer.rejected");
  assert.equal((await store.claimDueDeliveries(new Date(), 10, 60_000)).length, 0, "leased job is not re-claimed");
  await store.completeDelivery(jobs[0].delivery.id, {
    status: "delivered",
    attempt: 1,
    nextAttemptAt: new Date(),
    lastError: null,
    lastStatusCode: 200,
  });
  assert.equal((await store.listDeliveries(hook.id, 10))[0].status, "delivered");
  assert.equal(await store.deleteWebhook(hook.id), true);
  assert.equal((await store.listWebhooks()).length, 0);
});
