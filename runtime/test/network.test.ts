/**
 * Read-only Devnet test: indexes real signatures from docs/devnet-proof.md. Sends nothing.
 * Skipped unless RELAY_NETWORK_TESTS=1. RPC override: RELAY_RPC_URL.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import { RELAY_PROGRAM_ID } from "@relay-protocol/sdk";
import { Connection } from "@solana/web3.js";

import { buildApp } from "../src/app.js";
import { ExecutionService } from "../src/executions.js";
import { Indexer } from "../src/indexer.js";
import type { RelayRpc } from "../src/rpc.js";
import { MemoryStore } from "../src/store/memory.js";

const enabled = process.env.RELAY_NETWORK_TESTS === "1";
const ACCOUNT = "HkQ1uGitESghUvVePpWxcKwqLpEsr4WXoQpEcCXTiH7";
const AGENT = "9coWy8xgpM516zGMo3Daccp95ZJDXizQoffG8dt2LNWL";
const SIGS = {
  pays20: "2Tnky2mQTnLcH5zWpUbZFodttr6asrMRtvqADV5KfW9JucWJb3GFBXZLS75PbJEgzURQzBzckmqTbiqh2VCCnoRA",
  pays100: "3kpwYeYFwdtCVzL3Uwgy2bPvwq4d8gqMqHrTfnmQzTNo2Gx4K5pekohHMkQjh7CqqUo5tybBed9aigjtevpagdji",
  unapproved: "3uKHc4Gp7CxnN73tiG6e7rSxYEWTEgrJ7R5WA2K3BAqFJ5g9rY9UaynMvQHfSMs7gp2tDr56LM1Y4Xp9oAKU1RVV",
  request80: "3xjtLgTS7928xjKGdgHxFn2aSgWogxd1Cn2we9Bs9s71d5hSThenDEUsmVVKrtY6eiuukMihS99Gm8EBcFkM6oH9",
  breakerBlocked: "edvST497SYgdCp1wpADSF4TJEgvvqLBj9LhbJDGwX9wskygZazNeREkEsU2q9YPKUHvodx5jr5GwSmvDZ4D5NkT",
  revokedPays: "4PvfQ6Z9qRKnBi2FpeG4mvsKAmAXAZUrnhghbMdsZYTfhfa7uCpzDsGiVgAPyyPJ9JEwaKhyqPfgn5FMAdH1dsXG",
};

test("indexes real Devnet RELAY transactions (read-only)", { skip: !enabled && "set RELAY_NETWORK_TESTS=1", timeout: 120_000 }, async () => {
  const rpc = new Connection(process.env.RELAY_RPC_URL ?? "https://api.devnet.solana.com", "confirmed") as unknown as RelayRpc;
  const store = new MemoryStore();
  const indexer = new Indexer({ store, rpc, programId: RELAY_PROGRAM_ID, cluster: "devnet" });
  for (const sig of Object.values(SIGS)) {
    const r = await indexer.indexSignature(sig);
    assert.equal(r.status, "indexed", `${sig}: ${r.status}`);
  }

  const pays100 = (await store.getChainTransaction(SIGS.pays100))!;
  assert.equal(pays100.success, false);
  assert.equal(pays100.errorName, "ExceedsPerTransactionLimit");
  assert.equal(pays100.errorCode, 6012);
  assert.equal(pays100.instruction, "execute_transfer");
  assert.equal(pays100.executionAccount, ACCOUNT);
  assert.equal(pays100.agent, AGENT);

  const pays20 = (await store.getChainTransaction(SIGS.pays20))!;
  assert.equal(pays20.success, true);
  const transfer = pays20.events.find((e) => e.name === "TransferExecuted");
  assert.ok(transfer, "TransferExecuted event decoded");
  assert.equal(transfer!.data.amount, "20000000");

  assert.equal((await store.getChainTransaction(SIGS.unapproved))!.errorName, "RecipientNotApproved");
  assert.equal((await store.getChainTransaction(SIGS.revokedPays))!.errorName, "AgentRevoked");
  assert.ok((await store.getChainTransaction(SIGS.request80))!.events.some((e) => e.name === "ExecutionRequested"));
  assert.ok((await store.getChainTransaction(SIGS.breakerBlocked))!.events.some((e) => e.name === "CircuitBreakerTripped"));

  const app = await buildApp({
    store,
    executions: new ExecutionService({ store, rpc, programId: RELAY_PROGRAM_ID, cluster: "devnet" }),
    cluster: "devnet",
    programId: RELAY_PROGRAM_ID,
    apiKey: null,
  });
  const res = await app.inject({ method: "GET", url: `/v1/accounts/${ACCOUNT}/activity?limit=100` });
  assert.equal(res.statusCode, 200);
  const items = res.json().items as { signature: string; status: string; slot: number }[];
  assert.equal(items.length, Object.keys(SIGS).length);
  assert.deepEqual(items.map((i) => i.slot), [...items.map((i) => i.slot)].sort((a, b) => b - a), "newest first");
  assert.equal(items.filter((i) => i.status === "rejected").length, 3);
});
