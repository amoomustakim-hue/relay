import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { Keypair, LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import {
  _resetGenesisCheck,
  DEVNET_GENESIS,
  handleFund,
  parseOwner,
  RateLimiter,
  type DemoFundConfig,
  type FundDeps,
} from "../../api/_lib/demo-fund";

const config: DemoFundConfig = {
  rpcUrl: "x",
  lamports: 0.1 * LAMPORTS_PER_SOL,
  minFunderLamports: 0.5 * LAMPORTS_PER_SOL,
  alreadyFundedLamports: 0.05 * LAMPORTS_PER_SOL,
  perIpPerHour: 3,
  perInstancePerHour: 60,
};

function deps(over: Partial<{ genesis: string; ownerBal: number; funderBal: number; funder: Keypair | null }> = {}) {
  const funder = over.funder === undefined ? Keypair.generate() : over.funder;
  const sent: string[] = [];
  const d: FundDeps = {
    funder,
    config,
    ipLimiter: new RateLimiter(config.perIpPerHour),
    globalLimiter: new RateLimiter(config.perInstancePerHour),
    connection: {
      getGenesisHash: async () => over.genesis ?? DEVNET_GENESIS,
      getBalance: async (pk: PublicKey) => (funder && pk.equals(funder.publicKey) ? over.funderBal ?? 10 * LAMPORTS_PER_SOL : over.ownerBal ?? 0),
      getLatestBlockhash: async () => ({ blockhash: Keypair.generate().publicKey.toBase58(), lastValidBlockHeight: 100 }),
      sendRawTransaction: async () => {
        sent.push("tx");
        return "SIG";
      },
      confirmTransaction: async () => ({ context: { slot: 1 }, value: { err: null } }),
    } as unknown as FundDeps["connection"],
  };
  return { d, sent };
}

const owner = () => ({ owner: Keypair.generate().publicKey.toBase58() });

beforeEach(() => _resetGenesisCheck());

test("funds a fresh owner", async () => {
  const { d, sent } = deps();
  const r = await handleFund("POST", "1.1.1.1", owner(), d);
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { ok: true, signature: "SIG", lamports: config.lamports });
  assert.equal(sent.length, 1);
});

test("rejects bad input and methods", async () => {
  const { d } = deps();
  assert.equal((await handleFund("GET", "ip", owner(), d)).status, 405);
  assert.equal((await handleFund("POST", "ip", { owner: "nope" }, d)).status, 400);
  assert.equal((await handleFund("POST", "ip", null, d)).status, 400);
  // PDAs (off-curve) are refused
  const pda = PublicKey.findProgramAddressSync([Buffer.from("x")], Keypair.generate().publicKey)[0];
  assert.equal(parseOwner({ owner: pda.toBase58() }), null);
});

test("unavailable without a funder key, off devnet, or when the funder is low", async () => {
  assert.equal((await handleFund("POST", "ip", owner(), deps({ funder: null }).d)).status, 503);
  _resetGenesisCheck();
  const offDevnet = await handleFund("POST", "ip", owner(), deps({ genesis: "mainnet" }).d);
  assert.deepEqual(offDevnet.body, { ok: false, error: "not_devnet" });
  _resetGenesisCheck();
  assert.equal((await handleFund("POST", "ip", owner(), deps({ funderBal: 0.55 * LAMPORTS_PER_SOL }).d)).status, 503);
});

test("does not refund an address that already has SOL", async () => {
  const { d, sent } = deps({ ownerBal: LAMPORTS_PER_SOL });
  const r = await handleFund("POST", "ip", owner(), d);
  assert.equal(r.status, 200);
  assert.equal((r.body as { alreadyFunded?: boolean }).alreadyFunded, true);
  assert.equal(sent.length, 0);
});

test("rate limits per IP", async () => {
  const { d } = deps();
  for (let i = 0; i < 3; i++) assert.equal((await handleFund("POST", "9.9.9.9", owner(), d)).status, 200);
  const r = await handleFund("POST", "9.9.9.9", owner(), d);
  assert.equal(r.status, 429);
  assert.ok((r.body as { retryAfter?: number }).retryAfter! > 0);
  assert.equal((await handleFund("POST", "8.8.8.8", owner(), d)).status, 200);
});

test("limiter window slides", () => {
  const l = new RateLimiter(1, 1000);
  assert.equal(l.take("k", 0), 0);
  assert.ok(l.take("k", 500) > 0);
  assert.equal(l.take("k", 1500), 0);
});
