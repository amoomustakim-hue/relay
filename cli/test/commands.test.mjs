import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildProgram, commandPaths } from "../dist/program.js";

const BIN = fileURLToPath(new URL("../dist/index.js", import.meta.url));

const EXPECTED = [
  "init",
  "account create", "account list", "account inspect", "account deposit", "account withdraw", "account register-asset",
  "account suspend", "account reactivate", "account breaker",
  "agent authorize", "agent list", "agent inspect", "agent allow-recipient", "agent remove-recipient", "agent allow-program",
  "agent remove-program", "agent revoke", "agent renounce",
  "policy inspect", "policy set", "policy update",
  "execute", "simulate",
  "request list", "request approve", "request deny",
  "transaction list", "transaction inspect",
  "adapter list", "dev", "test", "deploy",
];

function quiet(cmd, sink) {
  cmd.exitOverride();
  cmd.configureOutput({ writeOut: (s) => sink.push(s), writeErr: (s) => sink.push(s) });
  for (const c of cmd.commands) quiet(c, sink);
}

async function helpFor(pathStr) {
  const program = buildProgram();
  const sink = [];
  quiet(program, sink);
  await assert.rejects(program.parseAsync(["node", "relay", ...pathStr.split(" "), "--help"]), (e) => e.code === "commander.helpDisplayed");
  return sink.join("");
}

test("every documented command is registered", () => {
  const paths = commandPaths(buildProgram());
  for (const p of EXPECTED) assert.ok(paths.includes(p), `missing command: relay ${p}`);
});

for (const p of EXPECTED) {
  test(`relay ${p} --help`, async () => {
    const help = await helpFor(p);
    assert.match(help, new RegExp(`Usage: relay ${p}`));
    assert.ok(help.split("\n").length > 3, "help has a description and options");
  });
}

test("global options appear in root help", async () => {
  const program = buildProgram();
  const sink = [];
  quiet(program, sink);
  await assert.rejects(program.parseAsync(["node", "relay", "--help"]), (e) => e.code === "commander.helpDisplayed");
  const help = sink.join("");
  for (const opt of ["--rpc <url>", "--keypair <path>", "--json", "--cluster <cluster>"]) assert.ok(help.includes(opt), opt);
});

test("required options are enforced", async () => {
  const program = buildProgram();
  const sink = [];
  quiet(program, sink);
  await assert.rejects(
    program.parseAsync(["node", "relay", "execute", "a", "b", "c", "1"]),
    (e) => e.code === "commander.missingMandatoryOptionValue" && /--purpose/.test(e.message),
  );
});

test("the built binary runs: --help, --version, adapter list --json, init", () => {
  const help = spawnSync(process.execPath, [BIN, "--help"], { encoding: "utf8" });
  assert.equal(help.status, 0);
  assert.match(help.stdout, /Usage: relay/);
  assert.doesNotMatch(help.stderr, /bigint/);
  assert.equal(fs.readFileSync(BIN, "utf8").split("\n")[0], "#!/usr/bin/env node");

  const v = spawnSync(process.execPath, [BIN, "--version"], { encoding: "utf8" });
  assert.match(v.stdout.trim(), /^\d+\.\d+\.\d+$/);

  const ad = spawnSync(process.execPath, [BIN, "adapter", "list", "--json"], { encoding: "utf8" });
  assert.equal(ad.status, 0);
  assert.equal(JSON.parse(ad.stdout).adapters[0].id, "spl-token-transfer@1.0.0");

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "relay-init-"));
  const init = spawnSync(process.execPath, [BIN, "--cluster", "localnet", "--keypair", "k.json", "init", "--json"], { cwd: dir, encoding: "utf8" });
  assert.equal(init.status, 0, init.stderr);
  const cfg = JSON.parse(fs.readFileSync(path.join(dir, "relay.config.json"), "utf8"));
  assert.deepEqual(cfg, { rpc: "http://127.0.0.1:8899", keypair: "k.json", cluster: "localnet" });
  const again = spawnSync(process.execPath, [BIN, "init"], { cwd: dir, encoding: "utf8" });
  assert.equal(again.status, 1);
  assert.match(again.stderr, /--force/);
});

test("invalid arguments fail with actionable errors and JSON error objects", () => {
  const r = spawnSync(process.execPath, [BIN, "account", "inspect", "not-a-key", "--json"], { encoding: "utf8", cwd: os.tmpdir() });
  assert.equal(r.status, 1);
  const out = JSON.parse(r.stdout);
  assert.equal(out.ok, false);
  assert.match(out.error.message, /not a base58 Solana public key/);

  const k = spawnSync(process.execPath, [BIN, "--keypair", path.join(os.tmpdir(), "does-not-exist.json"), "account", "suspend", "9yhzRYBeUKddHtsPbuCcSB9p76Syiz4H743t81Pw9215"], { encoding: "utf8", cwd: os.tmpdir() });
  assert.equal(k.status, 1);
  assert.match(k.stderr, /Keypair file not found/);
  assert.match(k.stderr, /solana-keygen new/);
});
