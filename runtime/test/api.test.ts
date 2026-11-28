import assert from "node:assert/strict";
import { test } from "node:test";

import { Keypair } from "@solana/web3.js";

import { API_KEY, fakeSig, fakeTransfer, nonRelayTx, relayTx, setup } from "./helpers.js";

const post = (app: Awaited<ReturnType<typeof setup>>["app"], key: string | null, body: unknown) =>
  app.inject({
    method: "POST",
    url: "/v1/executions",
    headers: key ? { "idempotency-key": key } : {},
    payload: body as object,
  });

test("healthz reports store and program", async () => {
  const { app } = await setup();
  const r = await app.inject({ method: "GET", url: "/healthz" });
  assert.equal(r.statusCode, 200);
  assert.equal(r.json().status, "ok");
  assert.equal(r.json().store, "memory");
});

test("POST /v1/executions submits once and is idempotent per key", async () => {
  const { app, rpc } = await setup();
  const { base64, signature } = relayTx();
  const first = await post(app, "key-1", { transaction: base64 });
  assert.equal(first.statusCode, 202);
  const e = first.json();
  assert.equal(e.status, "submitted");
  assert.equal(e.signature, signature);
  assert.match(e.explorer_url, /cluster=devnet/);

  const again = await post(app, "key-1", { transaction: base64 });
  assert.equal(again.statusCode, 200);
  assert.equal(again.json().id, e.id);
  assert.equal(rpc.sent.length, 1, "replay with the same key must not resubmit");

  const got = await app.inject({ method: "GET", url: `/v1/executions/${e.id}` });
  assert.equal(got.statusCode, 200);
  assert.equal(got.json().signature, signature);
});

test("same Idempotency-Key with a different payload is a 409", async () => {
  const { app } = await setup();
  assert.equal((await post(app, "key-2", { transaction: relayTx().base64 })).statusCode, 202);
  const conflict = await post(app, "key-2", { transaction: relayTx().base64 });
  assert.equal(conflict.statusCode, 409);
  assert.equal(conflict.json().error, "idempotency_conflict");
});

test("Idempotency-Key header is required", async () => {
  const { app } = await setup();
  const r = await post(app, null, { transaction: relayTx().base64 });
  assert.equal(r.statusCode, 400);
});

test("rejects transactions without a RELAY instruction, garbage, and unsigned transactions", async () => {
  const { app, rpc } = await setup();
  const nonRelay = await post(app, "k-a", { transaction: nonRelayTx() });
  assert.equal(nonRelay.statusCode, 422);
  assert.equal(nonRelay.json().error, "not_relay_transaction");

  const garbage = await post(app, "k-b", { transaction: Buffer.from("hello world").toString("base64") });
  assert.equal(garbage.statusCode, 400);
  assert.equal(garbage.json().error, "invalid_transaction");

  const unsigned = await post(app, "k-c", { transaction: relayTx({ sign: false }).base64 });
  assert.equal(unsigned.statusCode, 400);
  assert.equal(unsigned.json().error, "unsigned_transaction");

  // Signature from the wrong key.
  const { tx } = relayTx();
  tx.signatures[0] = Buffer.from(Keypair.generate().secretKey.slice(0, 64));
  const forged = await post(app, "k-d", { transaction: Buffer.from(tx.serialize()).toString("base64") });
  assert.equal(forged.statusCode, 400);
  assert.equal(forged.json().error, "invalid_signature");

  assert.equal(rpc.sent.length, 0);
});

test("GET /v1/executions/:id 404s for unknown ids and validates the uuid", async () => {
  const { app } = await setup();
  assert.equal((await app.inject({ method: "GET", url: "/v1/executions/00000000-0000-4000-8000-000000000000" })).statusCode, 404);
  assert.equal((await app.inject({ method: "GET", url: "/v1/executions/nope" })).statusCode, 400);
});

test("activity endpoint returns indexed successes and rejections, newest first, paginated", async () => {
  const { app, rpc, indexer } = await setup();
  const account = Keypair.generate().publicKey;
  const agent = Keypair.generate();
  const err = { InstructionError: [0, { Custom: 6012 }] } as const;
  const rows = [
    { signature: fakeSig(3), slot: 30, err },
    { signature: fakeSig(2), slot: 20, err: null },
    { signature: fakeSig(1), slot: 10, err: null },
  ];
  rpc.programSignatures = rows;
  for (const r of rows) {
    rpc.transactions.set(r.signature, fakeTransfer({ ...r, executionAccount: account, agent, err: r.err as never }));
  }
  await indexer.pollOnce();

  const r = await app.inject({ method: "GET", url: `/v1/accounts/${account.toBase58()}/activity?limit=2` });
  assert.equal(r.statusCode, 200);
  const body = r.json();
  assert.deepEqual(body.items.map((i: { slot: number }) => i.slot), [30, 20]);
  assert.equal(body.items[0].status, "rejected");
  assert.equal(body.items[0].error.name, "ExceedsPerTransactionLimit");
  assert.equal(body.items[0].error.code, 6012);
  assert.match(body.items[0].explorer_url, /explorer\.solana\.com\/tx\//);
  assert.equal(body.items[1].events[0].name, "TransferExecuted");
  assert.equal(body.next_before, fakeSig(2));

  const page2 = await app.inject({ method: "GET", url: `/v1/accounts/${account.toBase58()}/activity?limit=2&before=${fakeSig(2)}` });
  assert.deepEqual(page2.json().items.map((i: { slot: number }) => i.slot), [10]);
  assert.equal(page2.json().next_before, null);

  const tx = await app.inject({ method: "GET", url: `/v1/transactions/${fakeSig(3)}` });
  assert.equal(tx.statusCode, 200);
  assert.ok(tx.json().logs.length > 0);
  assert.equal((await app.inject({ method: "GET", url: `/v1/transactions/${fakeSig(9)}` })).statusCode, 404);
  assert.equal((await app.inject({ method: "GET", url: `/v1/accounts/not-a-key/activity` })).statusCode, 400);
});

test("webhook admin routes require the bearer API key", async () => {
  const { app } = await setup();
  const create = (auth?: string) =>
    app.inject({
      method: "POST",
      url: "/v1/webhooks",
      headers: auth ? { authorization: auth } : {},
      payload: { url: "https://example.test/hook", events: ["transfer.rejected"] },
    });
  assert.equal((await create()).statusCode, 401);
  assert.equal((await create("Bearer wrong")).statusCode, 401);
  const ok = await create(`Bearer ${API_KEY}`);
  assert.equal(ok.statusCode, 201);
  assert.match(ok.json().secret, /^whsec_/);

  const list = await app.inject({ method: "GET", url: "/v1/webhooks", headers: { authorization: `Bearer ${API_KEY}` } });
  assert.equal(list.json().items.length, 1);
  assert.equal(list.json().items[0].secret, undefined, "secret is only returned on creation");

  const bad = await app.inject({
    method: "POST",
    url: "/v1/webhooks",
    headers: { authorization: `Bearer ${API_KEY}` },
    payload: { url: "https://example.test/hook", events: ["not.a.type"] },
  });
  assert.equal(bad.statusCode, 400);

  const id = ok.json().id;
  const del = await app.inject({ method: "DELETE", url: `/v1/webhooks/${id}`, headers: { authorization: `Bearer ${API_KEY}` } });
  assert.equal(del.statusCode, 204);
  const del2 = await app.inject({ method: "DELETE", url: `/v1/webhooks/${id}`, headers: { authorization: `Bearer ${API_KEY}` } });
  assert.equal(del2.statusCode, 404);
});

test("admin routes are disabled when no API key is configured", async () => {
  const { app } = await setup({ apiKey: null });
  const r = await app.inject({ method: "GET", url: "/v1/webhooks", headers: { authorization: "Bearer anything" } });
  assert.equal(r.statusCode, 503);
});

test("OpenAPI document is served", async () => {
  const { app } = await setup();
  const r = await app.inject({ method: "GET", url: "/openapi.json" });
  assert.equal(r.statusCode, 200);
  assert.ok(r.json().paths["/v1/executions"]);
});
