import assert from "node:assert/strict";
import { test } from "node:test";

import { SendTransactionError } from "@solana/web3.js";

import { relayTx, setup } from "./helpers.js";

async function submitted() {
  const ctx = await setup();
  const { base64, signature } = relayTx();
  const { execution } = await ctx.executions.submit({ idempotencyKey: `k-${signature}`, transaction: base64 });
  assert.equal(execution.status, "submitted");
  return { ...ctx, execution, signature };
}

const types = async (store: Awaited<ReturnType<typeof setup>>["store"], url = "https://example.test/h") => {
  await store.createWebhook({ url, secret: "s".repeat(32), events: ["*"], executionAccount: null });
};

test("submitted -> confirmed when the signature is confirmed without error", async () => {
  const { executions, rpc, store, execution, signature } = await submitted();
  await types(store);
  // processed only: stays submitted
  rpc.statuses.set(signature, { slot: 5, confirmations: 0, err: null, confirmationStatus: "processed" });
  await executions.tick();
  assert.equal((await store.getExecution(execution.id))!.status, "submitted");

  rpc.statuses.set(signature, { slot: 5, confirmations: 1, err: null, confirmationStatus: "confirmed" });
  await executions.tick();
  const e = (await store.getExecution(execution.id))!;
  assert.equal(e.status, "confirmed");
  assert.equal(e.landed, true);
  assert.equal(e.slot, 5);
  const jobs = await store.claimDueDeliveries(new Date(), 10, 1000);
  assert.deepEqual(jobs.map((j) => j.event.type), ["execution.confirmed"]);
  // terminal: no longer tracked
  assert.equal(await executions.tick(), 0);
});

test("submitted -> failed with the decoded RELAY error when it lands and fails", async () => {
  const { executions, rpc, store, execution, signature } = await submitted();
  rpc.statuses.set(signature, {
    slot: 9,
    confirmations: null,
    err: { InstructionError: [0, { Custom: 6005 }] },
    confirmationStatus: "finalized",
  });
  await executions.tick();
  const e = (await store.getExecution(execution.id))!;
  assert.equal(e.status, "failed");
  assert.equal(e.landed, true);
  assert.equal(e.errorCode, 6005);
  assert.equal(e.errorName, "AgentRevoked");
});

test("submitted -> expired once the blockhash is no longer valid and the signature is unknown", async () => {
  const { executions, rpc, store, execution } = await submitted();
  await executions.tick();
  assert.equal((await store.getExecution(execution.id))!.status, "submitted");
  assert.equal(rpc.sent.length, 2, "rebroadcast while still valid");
  assert.equal(rpc.sent[1].skipPreflight, true);

  rpc.blockhashValid = false;
  await executions.tick();
  const e = (await store.getExecution(execution.id))!;
  assert.equal(e.status, "expired");
  assert.equal(e.landed, false);
});

test("expiry uses last_valid_block_height when the client provides it", async () => {
  const ctx = await setup();
  const { base64 } = relayTx();
  const { execution } = await ctx.executions.submit({ idempotencyKey: "lvbh", transaction: base64, lastValidBlockHeight: 150 });
  ctx.rpc.blockHeight = 150;
  await ctx.executions.tick();
  assert.equal((await ctx.store.getExecution(execution.id))!.status, "submitted");
  ctx.rpc.blockHeight = 151;
  await ctx.executions.tick();
  assert.equal((await ctx.store.getExecution(execution.id))!.status, "expired");
});

test("preflight rejection is recorded as failed (not landed) with the decoded error", async () => {
  const ctx = await setup();
  ctx.rpc.sendImpl = async () => {
    throw new SendTransactionError({
      action: "simulate",
      signature: "",
      transactionMessage: "Transaction simulation failed: Error processing Instruction 0: custom program error: 0x177c",
      logs: ["Program log: AnchorError occurred. Error Code: ExceedsPerTransactionLimit. Error Number: 6012. Error Message: x."],
    });
  };
  const { execution } = await ctx.executions.submit({ idempotencyKey: "pf", transaction: relayTx().base64 });
  assert.equal(execution.status, "failed");
  assert.equal(execution.landed, false);
  assert.equal(execution.errorName, "ExceedsPerTransactionLimit");
});

test("transport errors keep the execution received and the tracker retries", async () => {
  const ctx = await setup();
  let calls = 0;
  ctx.rpc.sendImpl = async () => {
    if (calls++ === 0) throw new Error("fetch failed");
    return "ok";
  };
  const { execution } = await ctx.executions.submit({ idempotencyKey: "net", transaction: relayTx().base64 });
  assert.equal(execution.status, "received");
  assert.equal(execution.lastError, "fetch failed");
  await ctx.executions.tick();
  const e = (await ctx.store.getExecution(execution.id))!;
  assert.equal(e.status, "submitted");
  assert.equal(e.submitAttempts, 2);
  assert.equal(ctx.rpc.sent[1].skipPreflight, false, "first successful send still runs preflight");
});

test("'already processed' on send counts as submitted", async () => {
  const ctx = await setup();
  ctx.rpc.sendImpl = async () => {
    throw new Error("Transaction simulation failed: This transaction has already been processed");
  };
  const { execution } = await ctx.executions.submit({ idempotencyKey: "dup", transaction: relayTx().base64 });
  assert.equal(execution.status, "submitted");
});
