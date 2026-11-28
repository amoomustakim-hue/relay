import assert from "node:assert/strict";
import { test } from "node:test";

import { BN } from "@anchor-lang/core";
import { Keypair } from "@solana/web3.js";

import { deriveWebhookEvents, parseRelayTransaction } from "../src/parser.js";
import { eventLog, fakeSig, fakeTransfer, PROGRAM_ID, setup } from "./helpers.js";

const REJECT = { InstructionError: [0, { Custom: 6012 }] } as never;

test("parses a successful execute_transfer: account, agent, instruction and events", () => {
  const account = Keypair.generate().publicKey;
  const agent = Keypair.generate();
  const t = parseRelayTransaction(fakeSig(1), fakeTransfer({ signature: fakeSig(1), slot: 1, executionAccount: account, agent, amount: 20 }), PROGRAM_ID)!;
  assert.equal(t.success, true);
  assert.equal(t.instruction, "execute_transfer");
  assert.equal(t.executionAccount, account.toBase58());
  assert.equal(t.agent, agent.publicKey.toBase58());
  assert.equal(t.events.length, 1);
  assert.equal(t.events[0].name, "TransferExecuted");
  assert.equal(t.events[0].data.amount, "20");
  assert.equal(t.events[0].data.purpose, "invoice #1");
  assert.equal(t.events[0].data.request_id, "01010101-0101-0101-0101-010101010101");
  assert.deepEqual(deriveWebhookEvents(t, "devnet").map((e) => e.type), ["transfer.executed"]);
});

test("parses an on-chain rejection: decoded error, no events, transfer.rejected webhook", () => {
  const account = Keypair.generate().publicKey;
  const agent = Keypair.generate();
  const raw = fakeTransfer({ signature: fakeSig(2), slot: 2, executionAccount: account, agent, err: REJECT });
  // Even if a reverted tx logged event data, it must not be reported as having happened.
  raw.meta!.logMessages!.unshift(
    eventLog("AgentRevocation", { execution_account: account, agent: agent.publicKey, by: agent.publicKey }),
  );
  const t = parseRelayTransaction(fakeSig(2), raw, PROGRAM_ID)!;
  assert.equal(t.success, false);
  assert.equal(t.errorCode, 6012);
  assert.equal(t.errorName, "ExceedsPerTransactionLimit");
  assert.deepEqual(t.events, []);
  assert.equal(t.executionAccount, account.toBase58());
  const evs = deriveWebhookEvents(t, "devnet");
  assert.deepEqual(evs.map((e) => [e.type, e.id]), [["transfer.rejected", `${fakeSig(2)}:rejected`]]);
});

test("maps breaker / request / revocation events to webhook types", () => {
  const account = Keypair.generate().publicKey;
  const agent = Keypair.generate();
  const pk = () => Keypair.generate().publicKey;
  const raw = fakeTransfer({
    signature: fakeSig(3),
    slot: 3,
    executionAccount: account,
    agent,
    extraLogs: [
      eventLog("CircuitBreakerTripped", {
        execution_account: account,
        mint: pk(),
        agent: agent.publicKey,
        attempted_amount: new BN(20),
        spent_in_window: new BN(50),
        limit: new BN(60),
        record: pk(),
      }),
      eventLog("ExecutionRequestResolved", {
        execution_account: account,
        agent: agent.publicKey,
        request: pk(),
        nonce: new BN(1),
        approved: true,
        by: pk(),
      }),
      eventLog("AgentRevocation", { execution_account: account, agent: agent.publicKey, by: pk() }),
      eventLog("AccountStatusChanged", { execution_account: account, suspended: true, by: pk() }),
    ],
  });
  const t = parseRelayTransaction(fakeSig(3), raw, PROGRAM_ID)!;
  assert.deepEqual(deriveWebhookEvents(t, "devnet").map((e) => e.type), [
    "transfer.executed",
    "breaker.tripped",
    "request.resolved",
    "agent.revoked",
    "account.suspended",
  ]);
});

test("indexer stores oldest-first, advances the cursor, is idempotent, and enqueues webhooks", async () => {
  const { rpc, indexer, store } = await setup();
  const hook = await store.createWebhook({ url: "https://r.test", secret: "x".repeat(20), events: ["*"], executionAccount: null });
  const account = Keypair.generate().publicKey;
  const agent = Keypair.generate();
  const sigs = [
    { signature: fakeSig(12), slot: 12, err: REJECT },
    { signature: fakeSig(11), slot: 11, err: null },
  ];
  rpc.programSignatures = [...sigs];
  for (const s of sigs) rpc.transactions.set(s.signature, fakeTransfer({ ...s, executionAccount: account, agent }));

  assert.deepEqual(await indexer.pollOnce(), { seen: 2, indexed: 2 });
  assert.equal(await store.getCursor(indexer.cursorName), fakeSig(12));
  assert.equal((await store.listDeliveries(hook.id, 10)).length, 2);

  // Nothing new: no refetch.
  const calls = rpc.getTransactionCalls;
  assert.deepEqual(await indexer.pollOnce(), { seen: 0, indexed: 0 });
  assert.equal(rpc.getTransactionCalls, calls);

  // Re-indexing a known signature is a no-op.
  assert.equal((await indexer.indexSignature(fakeSig(11))).status, "exists");

  // A new tx that the RPC can't serve yet blocks the cursor until it can.
  rpc.programSignatures.unshift({ signature: fakeSig(13), slot: 13, err: null });
  assert.deepEqual(await indexer.pollOnce(), { seen: 1, indexed: 0 });
  assert.equal(await store.getCursor(indexer.cursorName), fakeSig(12));
  rpc.transactions.set(fakeSig(13), fakeTransfer({ signature: fakeSig(13), slot: 13, executionAccount: account, agent }));
  assert.deepEqual(await indexer.pollOnce(), { seen: 1, indexed: 1 });
  assert.equal(await store.getCursor(indexer.cursorName), fakeSig(13));
  assert.equal((await store.listAccountActivity(account.toBase58(), { limit: 10 })).length, 3);
});

test("indexer backfill pages backwards and honours the backfill limit", async () => {
  const { rpc, store } = await setup();
  const { Indexer } = await import("../src/indexer.js");
  const indexer = new Indexer({ store, rpc, programId: PROGRAM_ID, cluster: "devnet", backfillLimit: 3, pageSize: 2 });
  const account = Keypair.generate().publicKey;
  const agent = Keypair.generate();
  for (let i = 5; i >= 1; i--) {
    const s = { signature: fakeSig(20 + i), slot: i, err: null };
    rpc.programSignatures.push(s);
    rpc.transactions.set(s.signature, fakeTransfer({ ...s, executionAccount: account, agent }));
  }
  assert.deepEqual(await indexer.pollOnce(), { seen: 3, indexed: 3 });
  const rows = await store.listAccountActivity(account.toBase58(), { limit: 10 });
  assert.deepEqual(rows.map((r) => r.slot), [5, 4, 3]);
});
