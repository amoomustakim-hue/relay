// Read-only network test against Solana Devnet. Skips (does not fail) when Devnet is unreachable
// or rate-limits us. Never signs or sends anything.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import os from "node:os";
import { fileURLToPath } from "node:url";

const BIN = fileURLToPath(new URL("../dist/index.js", import.meta.url));
// Demo Execution Account from docs/devnet-proof.md.
const EA = "HkQ1uGitESghUvVePpWxcKwqLpEsr4WXoQpEcCXTiH7";
const OWNER = "8zrkuFFsFu1dnMV4oY3XGuvFqahBU3xSCFsSvtasfVvY";
const AGENT = "9coWy8xgpM516zGMo3Daccp95ZJDXizQoffG8dt2LNWL";
const MINT = "8aYUnjjsonakBfx562YCAjD7cNMPNDfMb8HhJhokJPUg";
const RPC = process.env.RELAY_RPC_URL ?? "https://api.devnet.solana.com";
const NETWORK_ERR = /fetch failed|ENOTFOUND|ECONNREFUSED|ETIMEDOUT|EAI_AGAIN|429|Too Many Requests|reach the RPC|rate-limited/i;

function run(args, timeoutMs = 90_000) {
  return new Promise((resolve) => {
    // cwd = tmp so no relay.config.json is picked up.
    const child = spawn(process.execPath, [BIN, "--rpc", RPC, ...args], { cwd: os.tmpdir() });
    let stdout = "", stderr = "";
    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr += d));
    const timer = setTimeout(() => child.kill(), timeoutMs);
    child.on("exit", (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr, timedOut: code === null });
    });
  });
}

function skipIfOffline(t, r) {
  if (r.timedOut || (r.code !== 0 && NETWORK_ERR.test(r.stdout + r.stderr))) {
    t.skip(`Devnet unreachable or rate-limited: ${(r.stdout + r.stderr).slice(0, 200)}`);
    return true;
  }
  return false;
}

test("relay account inspect <demo EA> --json reads real Devnet state", async (t) => {
  const r = await run(["account", "inspect", EA, "--json"]);
  if (skipIfOffline(t, r)) return;
  assert.equal(r.code, 0, r.stderr + r.stdout);
  const j = JSON.parse(r.stdout);
  assert.equal(j.address, EA);
  assert.equal(j.owner, OWNER);
  assert.equal(j.cluster, "devnet");
  assert.ok(["active", "suspended"].includes(j.status));
  assert.match(j.explorerUrl, /cluster=devnet/);
  const vault = j.vaults.find((v) => v.mint === MINT);
  assert.ok(vault, "dUSDC vault present");
  assert.equal(vault.decimals, 6);
  assert.match(vault.balance.ui, /^\d+(\.\d+)?$/);
  assert.equal(vault.totalDeposited.ui, "1000");
  const agent = j.agents.find((a) => a.agent === AGENT);
  assert.ok(agent, "demo agent present");
  assert.equal(agent.status, "revoked");
  assert.equal(agent.policies[0].maxPerTx.ui, "50");
  assert.ok(Array.isArray(j.pendingRequests));
});
