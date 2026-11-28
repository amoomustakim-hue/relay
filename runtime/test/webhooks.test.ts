import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { test } from "node:test";

import { MemoryStore } from "../src/store/memory.js";
import { backoffDelayMs, signWebhookPayload, verifyWebhookSignature, WebhookDispatcher } from "../src/webhooks.js";

test("signature is HMAC-SHA256 over `${t}.${body}` in t=,v1= format", () => {
  const body = '{"a":1}';
  const header = signWebhookPayload("secret", body, 1700000000);
  const expected = createHmac("sha256", "secret").update(`1700000000.${body}`).digest("hex");
  assert.equal(header, `t=1700000000,v1=${expected}`);
  assert.ok(verifyWebhookSignature("secret", body, header, 1700000010));
  assert.ok(!verifyWebhookSignature("other", body, header, 1700000010));
  assert.ok(!verifyWebhookSignature("secret", body + " ", header, 1700000010));
  assert.ok(!verifyWebhookSignature("secret", body, header, 1700009999), "stale timestamp rejected");
});

test("backoff doubles and is capped", () => {
  assert.deepEqual([1, 2, 3, 4, 5].map((a) => backoffDelayMs(a, 1000, 5000)), [1000, 2000, 4000, 5000, 5000]);
});

async function fixture(statuses: (number | Error)[], maxAttempts = 3) {
  const store = new MemoryStore();
  const hook = await store.createWebhook({
    url: "https://receiver.test/hook",
    secret: "whsec_test",
    events: ["transfer.rejected"],
    executionAccount: null,
  });
  let clock = Date.now() + 1000;
  const calls: { headers: Record<string, string>; body: string }[] = [];
  const dispatcher = new WebhookDispatcher({
    store,
    maxAttempts,
    backoffBaseMs: 1000,
    backoffMaxMs: 60_000,
    now: () => new Date(clock),
    fetch: async (_url, init) => {
      calls.push({ headers: init.headers, body: init.body });
      const s = statuses[Math.min(calls.length - 1, statuses.length - 1)];
      if (s instanceof Error) throw s;
      return { status: s };
    },
  });
  const advance = (ms: number) => (clock += ms);
  return { store, hook, dispatcher, calls, advance, now: () => clock };
}

const event = (type: string, id = "sig:rejected") => ({
  id,
  type,
  executionAccount: "acct",
  payload: { signature: "sig" },
  createdAt: new Date(),
});

test("delivers signed payloads, retries with exponential backoff, then succeeds", async () => {
  const f = await fixture([500, new Error("ECONNRESET"), 200], 5);
  await f.store.enqueueEvent(event("transfer.rejected"));
  await f.store.enqueueEvent(event("transfer.executed", "other")); // filtered out by the webhook

  assert.equal(await f.dispatcher.processDue(), 1);
  assert.equal(f.calls.length, 1);
  const { headers, body } = f.calls[0];
  assert.ok(verifyWebhookSignature("whsec_test", body, headers["x-relay-signature"], Math.floor(f.now() / 1000)));
  assert.equal(headers["x-relay-event-id"], "sig:rejected");
  assert.equal(headers["x-relay-delivery-attempt"], "1");
  assert.equal(JSON.parse(body).type, "transfer.rejected");

  let [d] = await f.store.listDeliveries(f.hook.id, 10);
  assert.equal(d.status, "pending");
  assert.equal(d.attempt, 1);
  assert.equal(d.lastStatusCode, 500);
  assert.equal(d.nextAttemptAt.getTime() - f.now(), 1000);

  // not due yet
  assert.equal(await f.dispatcher.processDue(), 0);
  f.advance(1000);
  assert.equal(await f.dispatcher.processDue(), 1);
  [d] = await f.store.listDeliveries(f.hook.id, 10);
  assert.equal(d.attempt, 2);
  assert.equal(d.lastError, "ECONNRESET");
  assert.equal(d.nextAttemptAt.getTime() - f.now(), 2000, "second retry waits twice as long");

  f.advance(2000);
  await f.dispatcher.processDue();
  [d] = await f.store.listDeliveries(f.hook.id, 10);
  assert.equal(d.status, "delivered");
  assert.equal(d.attempt, 3);
  assert.equal(f.calls[2].headers["x-relay-event-id"], "sig:rejected", "same event id on every retry");
});

test("gives up after maxAttempts and marks the delivery failed", async () => {
  const f = await fixture([503], 3);
  await f.store.enqueueEvent(event("transfer.rejected"));
  for (let i = 0; i < 10; i++) {
    await f.dispatcher.processDue();
    f.advance(60_000);
  }
  const [d] = await f.store.listDeliveries(f.hook.id, 10);
  assert.equal(d.status, "failed");
  assert.equal(d.attempt, 3);
  assert.equal(f.calls.length, 3);
});

test("events are de-duplicated by id at enqueue time", async () => {
  const f = await fixture([200]);
  await f.store.enqueueEvent(event("transfer.rejected"));
  await f.store.enqueueEvent(event("transfer.rejected"));
  assert.equal((await f.store.listDeliveries(f.hook.id, 10)).length, 1);
});
