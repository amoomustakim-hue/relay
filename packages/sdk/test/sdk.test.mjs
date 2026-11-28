import { test } from "node:test";
import assert from "node:assert/strict";
import { Keypair, PublicKey } from "@solana/web3.js";
import {
  RELAY_PROGRAM_ID,
  authorizeSpend,
  breakerWouldTrip,
  decodeFixedString,
  decodeRelayError,
  encodePurpose,
  findAgentAuthorization,
  findExecutionAccount,
  findRecord,
  fromBaseUnits,
  intentHash,
  remainingAllowance,
  toBaseUnits,
} from "../dist/index.js";

test("program id comes from the IDL", () => {
  assert.equal(RELAY_PROGRAM_ID.toBase58(), "9yhzRYBeUKddHtsPbuCcSB9p76Syiz4H743t81Pw9215");
});

test("purpose encoding round-trips and enforces bounds", () => {
  const p = encodePurpose("invoice #1042");
  assert.equal(p.length, 64);
  assert.equal(decodeFixedString(p), "invoice #1042");
  assert.throws(() => encodePurpose("   "));
  assert.throws(() => encodePurpose("x".repeat(65)));
});

test("amount conversion is exact", () => {
  assert.equal(toBaseUnits("20", 6), 20_000_000n);
  assert.equal(toBaseUnits("0.000001", 6), 1n);
  assert.equal(toBaseUnits(12.5, 6), 12_500_000n);
  assert.throws(() => toBaseUnits("1.0000001", 6));
  assert.equal(fromBaseUnits(20_500_000n, 6), "20.5");
});

test("PDAs are deterministic and distinct", () => {
  const owner = Keypair.generate().publicKey;
  const ea0 = findExecutionAccount(owner, 0);
  assert.ok(ea0.equals(findExecutionAccount(owner, 0n)));
  assert.ok(!ea0.equals(findExecutionAccount(owner, 1)));
  const auth = findAgentAuthorization(ea0, Keypair.generate().publicKey);
  assert.ok(!findRecord(auth, 0).equals(findRecord(auth, 1)));
  assert.ok(!PublicKey.isOnCurve(ea0.toBytes()));
});

test("policy mirror matches program semantics", () => {
  const limits = { maxPerTx: 50n, dailyLimit: 100n };
  const s0 = { windowStart: 0n, spentInWindow: 0n };
  const now = 1_750_000_000n;
  assert.deepEqual(authorizeSpend(limits, s0, now, 51n), { ok: false, reason: "ExceedsPerTransactionLimit" });
  const r = authorizeSpend(limits, s0, now, 50n);
  assert.ok(r.ok);
  const s1 = { windowStart: now, spentInWindow: 80n };
  assert.equal(remainingAllowance(limits, s1, now + 1n), 20n);
  assert.equal(remainingAllowance(limits, s1, now + 86_400n), 50n);
  assert.ok(breakerWouldTrip(60n, { windowStart: now, spentInWindow: 50n }, now, 11n));
  assert.ok(!breakerWouldTrip(0n, s1, now, 10_000n));
});

test("errors decode from structured errors and logs", () => {
  assert.equal(decodeRelayError({ InstructionError: [0, { Custom: 6012 }] }).name, "ExceedsPerTransactionLimit");
  assert.equal(decodeRelayError(null, ["Program log: AnchorError ... Error Number: 6005. Error Message: x"]).name, "AgentRevoked");
  assert.equal(decodeRelayError(new Error("custom program error: 0x7f8")).name, "ConstraintDuplicateMutableAccount");
});

test("intent hash is sha256", () => {
  assert.equal(Buffer.from(intentHash("abc")).toString("hex"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
});
