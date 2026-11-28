import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Keypair, PublicKey } from "@solana/web3.js";
import { RelayError } from "@relay-protocol/sdk";
import { parseAmount, parseCluster, parseExpiry, parsePositiveInt, parsePubkey } from "../dist/lib/parse.js";
import { CLUSTER_RPC, loadConfig, resolveSettings, writeConfig } from "../dist/lib/config.js";
import { amountJson, errorReport, kv, renderError, table, toJson, toPlain, TxFailure } from "../dist/lib/output.js";
import { CliError } from "../dist/lib/errors.js";
import { validatorArgs } from "../dist/commands/tooling.js";
import { ADAPTERS } from "../dist/commands/adapter.js";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "relay-cli-"));

// ------------------------------------------------------------------ amount parsing

test("parseAmount converts decimal token units with the mint's decimals", () => {
  assert.equal(parseAmount("12.5", 6), 12_500_000n);
  assert.equal(parseAmount("0.000001", 6), 1n);
  assert.equal(parseAmount(".5", 6), 500_000n);
  assert.equal(parseAmount("1_000", 0), 1000n);
  assert.equal(parseAmount("7", 9), 7_000_000_000n);
  assert.equal(parseAmount("0", 6, { allowZero: true }), 0n);
});

test("parseAmount rejects bad input with actionable errors", () => {
  assert.throws(() => parseAmount("0", 6), /greater than zero/);
  assert.throws(() => parseAmount("-1", 6), CliError);
  assert.throws(() => parseAmount("1e3", 6), CliError);
  assert.throws(() => parseAmount("abc", 6), /plain decimal/);
  assert.throws(() => parseAmount("1.0000001", 6), /6 decimals/);
  assert.throws(() => parseAmount("18446744073709551616", 0), /u64/);
});

// ------------------------------------------------------------------ expiry parsing

test("parseExpiry accepts unix seconds and ISO dates in the future", () => {
  const now = 1_800_000_000;
  assert.equal(parseExpiry("1900000000", now), 1_900_000_000n);
  assert.equal(parseExpiry("2030-01-01T00:00:00Z", now), BigInt(Date.UTC(2030, 0, 1) / 1000));
  assert.equal(parseExpiry("2030-01-01", now), BigInt(Date.UTC(2030, 0, 1) / 1000));
});

test("parseExpiry rejects past, millisecond and malformed values", () => {
  const now = 1_800_000_000;
  assert.throws(() => parseExpiry("1700000000", now), /in the past/);
  assert.throws(() => parseExpiry("1900000000000", now), /milliseconds/);
  assert.throws(() => parseExpiry("tomorrow", now), CliError);
  assert.throws(() => parseExpiry("12/31/2030", now), CliError);
});

test("parsePubkey, parseCluster, parsePositiveInt", () => {
  const k = Keypair.generate().publicKey;
  assert.ok(parsePubkey(k.toBase58()).equals(k));
  assert.throws(() => parsePubkey("nope", "agent"), /Invalid agent/);
  assert.equal(parseCluster("localnet"), "localnet");
  assert.throws(() => parseCluster("testnet2"), /Unknown cluster/);
  assert.equal(parsePositiveInt("60", "--ttl", 60, 604800), 60);
  assert.throws(() => parsePositiveInt("59", "--ttl", 60, 604800), /between/);
  assert.throws(() => parsePositiveInt("1.5", "--id"), CliError);
});

// ------------------------------------------------------------------ config

test("loadConfig returns empty when the file is missing and validates contents", () => {
  const dir = tmp();
  assert.deepEqual(loadConfig(dir), { config: {}, path: null });
  const ea = Keypair.generate().publicKey.toBase58();
  fs.writeFileSync(path.join(dir, "relay.config.json"), JSON.stringify({ rpc: "http://x", cluster: "localnet", keypair: "k.json", executionAccount: ea }));
  const { config, path: p } = loadConfig(dir);
  assert.equal(p, path.join(dir, "relay.config.json"));
  assert.deepEqual(config, { rpc: "http://x", cluster: "localnet", keypair: "k.json", executionAccount: ea });

  fs.writeFileSync(path.join(dir, "relay.config.json"), "{ not json");
  assert.throws(() => loadConfig(dir), /not valid JSON/);
  fs.writeFileSync(path.join(dir, "relay.config.json"), JSON.stringify({ cluster: "moon" }));
  assert.throws(() => loadConfig(dir), /cluster/);
  fs.writeFileSync(path.join(dir, "relay.config.json"), JSON.stringify({ mint: "bad" }));
  assert.throws(() => loadConfig(dir), /mint/);
});

test("resolveSettings precedence: flags > config > defaults", () => {
  const none = { config: {}, path: null };
  const d = resolveSettings({}, none);
  assert.equal(d.rpc, CLUSTER_RPC.devnet);
  assert.equal(d.cluster, "devnet");
  assert.equal(d.keypairPath, path.join(os.homedir(), ".config", "solana", "id.json"));

  const cfg = { config: { rpc: "https://my-devnet-rpc.example", cluster: "devnet", keypair: "owner.json" }, path: "x" };
  const c = resolveSettings({}, cfg);
  assert.equal(c.rpc, "https://my-devnet-rpc.example");
  assert.equal(c.keypairPath, path.resolve("owner.json"));

  const f = resolveSettings({ cluster: "localnet", keypair: "agent.json", json: true }, cfg);
  assert.equal(f.rpc, CLUSTER_RPC.localnet);
  assert.equal(f.cluster, "localnet");
  assert.equal(f.keypairPath, path.resolve("agent.json"));
  assert.equal(f.json, true);

  const r = resolveSettings({ rpc: "http://127.0.0.1:8899" }, none);
  assert.equal(r.cluster, "localnet");
});

test("writeConfig refuses to overwrite without force", () => {
  const dir = tmp();
  writeConfig(dir, { cluster: "devnet" }, false);
  assert.throws(() => writeConfig(dir, { cluster: "localnet" }, false), /already exists/);
  writeConfig(dir, { cluster: "localnet" }, true);
  assert.equal(loadConfig(dir).config.cluster, "localnet");
});

// ------------------------------------------------------------------ output

test("toPlain makes bigint and PublicKey JSON-safe", () => {
  const pk = new PublicKey("9yhzRYBeUKddHtsPbuCcSB9p76Syiz4H743t81Pw9215");
  assert.deepEqual(toPlain({ a: 1n, b: pk, c: [2n], d: undefined, e: null }), { a: "1", b: pk.toBase58(), c: ["2"], e: null });
  assert.equal(JSON.parse(toJson({ x: 10n })).x, "10");
  assert.deepEqual(amountJson(12_500_000n, 6), { raw: "12500000", ui: "12.5", decimals: 6 });
});

test("kv and table align columns", () => {
  assert.equal(kv([["A", 1], ["Longer", "x"]]), "A:      1\nLonger: x");
  const t = table(["H1", "H2"], [["a", "bbb"]]).split("\n");
  assert.equal(t[0], "H1  H2");
  assert.equal(t[2], "a   bbb");
  assert.equal(table(["H"], []), "(none)");
});

test("errors render with RELAY names, hints, landed status and explorer links", () => {
  const re = new RelayError({ code: 6012, name: "ExceedsPerTransactionLimit", message: "Amount exceeds the per-transaction limit", source: "relay" });
  const rep = errorReport(re);
  assert.equal(rep.error.name, "ExceedsPerTransactionLimit");
  assert.equal(rep.error.code, 6012);
  assert.match(rep.error.hint, /max-per-tx/);

  const f = new TxFailure({ name: "RecipientNotApproved", message: "Recipient is not approved", code: 6009, landed: true, signature: "SIG", explorerUrl: "https://explorer/tx/SIG" });
  const text = renderError(errorReport(f));
  assert.match(text, /RecipientNotApproved \(6009\)/);
  assert.match(text, /LANDED on-chain/);
  assert.match(text, /https:\/\/explorer\/tx\/SIG/);
  assert.match(renderError(errorReport(new TxFailure({ name: "X", message: "y", landed: false }))), /simulation/);

  assert.match(errorReport(new Error("Account does not exist or has no data Abc")).error.message, /does not exist/);
  assert.equal(errorReport(new CliError("bad", "do this")).error.hint, "do this");
});

// ------------------------------------------------------------------ tooling

test("validator args load RELAY Core at its program id", () => {
  const args = validatorArgs("/r/target/deploy/relay_core.so", { ledger: "/r/test-ledger", reset: true });
  assert.deepEqual(args.slice(0, 3), ["--bpf-program", "9yhzRYBeUKddHtsPbuCcSB9p76Syiz4H743t81Pw9215", "/r/target/deploy/relay_core.so"]);
  assert.ok(args.includes("--reset"));
});

test("adapter list has the built-in SPL Token adapter and only planned others", () => {
  const builtin = ADAPTERS.filter((a) => a.status === "built-in");
  assert.equal(builtin.length, 1);
  assert.equal(builtin[0].id, "spl-token-transfer@1.0.0");
  assert.equal(builtin[0].program, "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
  assert.deepEqual(builtin[0].operations, ["transfer"]);
  assert.ok(ADAPTERS.filter((a) => a.status !== "built-in").every((a) => a.status === "planned"));
});
