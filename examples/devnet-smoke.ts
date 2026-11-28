/**
 * RELAY Devnet smoke test: runs the full demo story as REAL Devnet transactions and writes a
 * report with Solana Explorer links to docs/devnet-proof.md.
 *
 *   RELAY_FUNDER_KEYPAIR=path/to/funded-devnet-keypair.json pnpm smoke:devnet
 *
 * The funder only pays SOL to fresh demo wallets (owner, agent). Everything else is done by
 * those wallets through @relay-protocol/sdk. Rejections are sent with skipPreflight so the
 * failing transaction LANDS on-chain: proof that the program, not the client, enforces policy.
 */
import fs from "node:fs";
import path from "node:path";
import { createMint, getOrCreateAssociatedTokenAccount, mintTo } from "@solana/spl-token";
import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, SystemProgram, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import {
  explorerAddress,
  fromBaseUnits,
  intentHash,
  keypairFromJson,
  KeypairWallet,
  RelayClient,
  TxResult,
} from "@relay-protocol/sdk";

const RPC = process.env.RELAY_RPC_URL ?? "https://api.devnet.solana.com";
const FUNDER = process.env.RELAY_FUNDER_KEYPAIR ?? path.resolve("../target/deploy/devnet-deployer.json");
const DEMO_DIR = path.resolve(".demo");
const REPORT = path.resolve("../docs/devnet-proof.md");
const U = 1_000_000n; // dUSDC has 6 decimals

const connection = new Connection(RPC, "confirmed");
const rows: { step: string; expect: string; result: string; link: string }[] = [];

function loadOrCreate(name: string): Keypair {
  fs.mkdirSync(DEMO_DIR, { recursive: true });
  const p = path.join(DEMO_DIR, `${name}.json`);
  if (fs.existsSync(p)) return keypairFromJson(fs.readFileSync(p, "utf8"));
  const k = Keypair.generate();
  fs.writeFileSync(p, JSON.stringify(Array.from(k.secretKey)), { mode: 0o600 });
  return k;
}

async function topUp(funder: Keypair, to: PublicKey, sol: number) {
  const bal = await connection.getBalance(to);
  const want = Math.round(sol * LAMPORTS_PER_SOL);
  if (bal >= want) return;
  await sendAndConfirmTransaction(
    connection,
    new Transaction().add(SystemProgram.transfer({ fromPubkey: funder.publicKey, toPubkey: to, lamports: want - bal })),
    [funder],
  );
}

function log(step: string, expect: string, res: TxResult & { outcome?: string }) {
  const result = res.ok ? `✅ ${res.outcome ?? "confirmed"}` : `❌ ${res.error?.name}${res.landed ? " (landed on-chain)" : " (rejected in simulation)"}`;
  const link = res.explorerUrl ? `[tx](${res.explorerUrl})` : "—";
  rows.push({ step, expect, result, link });
  console.log(`${step.padEnd(48)} ${result}  ${res.signature ?? ""}`);
}

function check(cond: boolean, msg: string) {
  if (!cond) {
    console.error(`\nUNEXPECTED: ${msg}`);
    process.exitCode = 1;
  }
}

async function main() {
  const funder = keypairFromJson(fs.readFileSync(FUNDER, "utf8"));
  const owner = Keypair.generate(); // fresh each run: a brand-new Execution Account
  const agent = Keypair.generate();
  const recipient = loadOrCreate("supplier");
  fs.mkdirSync(DEMO_DIR, { recursive: true });
  fs.writeFileSync(path.join(DEMO_DIR, "last-owner.json"), JSON.stringify(Array.from(owner.secretKey)), { mode: 0o600 });
  fs.writeFileSync(path.join(DEMO_DIR, "last-agent.json"), JSON.stringify(Array.from(agent.secretKey)), { mode: 0o600 });

  console.log(`RPC ${RPC}\nfunder ${funder.publicKey.toBase58()}\nowner  ${owner.publicKey.toBase58()}\nagent  ${agent.publicKey.toBase58()}\nsupplier ${recipient.publicKey.toBase58()}\n`);
  await topUp(funder, owner.publicKey, 0.3);
  await topUp(funder, agent.publicKey, 0.08);

  // Test stablecoin "dUSDC" (6 decimals), minted by the owner.
  const mint = await createMint(connection, owner, owner.publicKey, null, 6);
  const ownerAta = await getOrCreateAssociatedTokenAccount(connection, owner, mint, owner.publicKey);
  await mintTo(connection, owner, mint, ownerAta.address, owner, 1_000n * U);
  console.log(`dUSDC mint ${mint.toBase58()}\n`);

  const ownerClient = new RelayClient(connection, new KeypairWallet(owner));
  const agentClient = new RelayClient(connection, new KeypairWallet(agent));

  // ---- 1. Owner sets up the account
  const created = await ownerClient.createExecutionAccount({ accountId: 0 });
  const ea = created.executionAccount;
  log("Create Execution Account", "confirmed", created);
  log("Register dUSDC vault", "confirmed", await ownerClient.registerAsset(ea, mint));
  log("Deposit 1,000 dUSDC", "confirmed", await ownerClient.deposit(ea, mint, 1_000n * U));
  log("Authorize agent", "confirmed", await ownerClient.authorizeAgent({ executionAccount: ea, agent: agent.publicKey, label: "demo-agent" }));
  log("Approve recipient (supplier)", "confirmed", await ownerClient.addApprovedRecipient(ea, agent.publicKey, recipient.publicKey));
  log("Approve SPL Token program", "confirmed", await ownerClient.addApprovedProgram(ea, agent.publicKey));
  log(
    "Policy: 50/tx, 300/day, approval up to 500",
    "confirmed",
    await ownerClient.configurePolicy({ executionAccount: ea, agent: agent.publicKey, mint, maxPerTx: 50n * U, dailyLimit: 300n * U, approvalLimit: 500n * U }),
  );

  const t = { executionAccount: ea, mint, recipient: recipient.publicKey };

  // ---- 2. Agent acts within limits
  const ok20 = await agentClient.executeTransfer({ ...t, amount: 20n * U, purpose: "invoice #1042 - cloud hosting", intentHash: intentHash("pay supplier invoice 1042") });
  log("Agent pays 20 (within limits)", "executed", ok20);
  check(ok20.ok && ok20.outcome === "executed", "20 transfer should execute");

  // ---- 3. Over the per-transaction limit: rejected ON-CHAIN
  const pre = await agentClient.preflightTransfer({ ...t, amount: 100n * U });
  console.log(`  preflight(100): ok=${pre.ok} reason=${pre.reason} canEscalate=${pre.canEscalate}`);
  const no100 = await agentClient.executeTransfer({ ...t, amount: 100n * U, purpose: "invoice #1043", skipPreflight: true });
  log("Agent pays 100 (over 50 limit)", "ExceedsPerTransactionLimit", no100);
  check(!no100.ok && no100.landed && no100.error?.name === "ExceedsPerTransactionLimit", "100 transfer must be rejected on-chain");

  // ---- 4. Unapproved recipient: rejected ON-CHAIN
  const stranger = Keypair.generate().publicKey;
  const noStranger = await agentClient.executeTransfer({ ...t, recipient: stranger, amount: 5n * U, purpose: "send to unknown wallet", skipPreflight: true });
  log("Agent pays an unapproved wallet", "RecipientNotApproved", noStranger);
  check(!noStranger.ok && noStranger.error?.name === "RecipientNotApproved", "unapproved recipient must be rejected");

  // ---- 5. Escalation: agent asks, owner approves
  const req = await agentClient.requestTransfer({ ...t, amount: 80n * U, purpose: "invoice #1044 - annual license", ttlSeconds: 3600 });
  log("Agent requests 80 (needs approval)", "request created", req);
  check(req.ok && !!req.request, "request should be created");
  const approved = await ownerClient.approveRequest(req.request!);
  const approvedRec = await ownerClient.fetchRecord(approved.record);
  log("Owner approves the 80 request", "approved_by_owner", { ...approved, outcome: approvedRec.outcome });
  check(approvedRec.outcome === "approved_by_owner", "approval should execute");

  // ---- 6. Circuit breaker: total autonomous spend capped at 60 (window resets on configure)
  log("Owner sets circuit breaker at 60", "confirmed", await ownerClient.configureCircuitBreaker(ea, mint, 60n * U));
  const b50 = await agentClient.executeTransfer({ ...t, amount: 50n * U, purpose: "invoice #1045" });
  log("Agent pays 50 (breaker 50/60)", "executed", b50);
  const trip = await agentClient.executeTransfer({ ...t, amount: 20n * U, purpose: "invoice #1046" });
  log("Agent pays 20 (would exceed 60)", "blocked_by_breaker", trip);
  check(trip.ok && trip.outcome === "blocked_by_breaker", "breaker should trip");
  const frozen = await agentClient.executeTransfer({ ...t, amount: 1n * U, purpose: "invoice #1047", skipPreflight: true });
  log("Agent pays 1 while frozen", "AccountSuspended", frozen);
  check(frozen.error?.name === "AccountSuspended", "frozen account must reject");
  log("Owner resets breaker", "confirmed", await ownerClient.configureCircuitBreaker(ea, mint, 0n));
  log("Owner reactivates account", "confirmed", await ownerClient.reactivate(ea));

  // ---- 7. Revocation
  log("Owner revokes the agent", "confirmed", await ownerClient.revokeAgent(ea, agent.publicKey));
  const revoked = await agentClient.executeTransfer({ ...t, amount: 1n * U, purpose: "after revoke", skipPreflight: true });
  log("Revoked agent pays 1", "AgentRevoked", revoked);
  check(revoked.error?.name === "AgentRevoked", "revoked agent must be rejected");

  // ---- Summary from chain state
  const vault = await ownerClient.fetchVault(ea, mint);
  const records = await ownerClient.listRecords(ea);
  const supplierBal = await connection.getTokenAccountBalance((await getOrCreateAssociatedTokenAccount(connection, owner, mint, recipient.publicKey)).address);
  console.log(`\nVault balance: ${fromBaseUnits(vault.balance, 6)} dUSDC | supplier received: ${supplierBal.value.uiAmountString} dUSDC | on-chain records: ${records.length}`);
  check(vault.balance === 850n * U, "vault should hold 850 (1000 - 20 - 80 - 50)");

  const md = [
    `# RELAY Devnet proof`,
    ``,
    `Generated by \`examples/devnet-smoke.ts\` on ${new Date().toISOString()}. Every row is a real Solana Devnet transaction.`,
    `Rejected rows were sent with \`skipPreflight\`, so they **landed on-chain and failed inside the RELAY program**. Open the link to see the program error in the logs.`,
    ``,
    `- Program: [\`${ea && "9yhzRYBeUKddHtsPbuCcSB9p76Syiz4H743t81Pw9215"}\`](${explorerAddress("9yhzRYBeUKddHtsPbuCcSB9p76Syiz4H743t81Pw9215")})`,
    `- Execution Account: [\`${ea.toBase58()}\`](${explorerAddress(ea)})`,
    `- Owner: \`${owner.publicKey.toBase58()}\` · Agent: \`${agent.publicKey.toBase58()}\` · Supplier: \`${recipient.publicKey.toBase58()}\``,
    `- Test mint (dUSDC, 6 decimals): [\`${mint.toBase58()}\`](${explorerAddress(mint)})`,
    `- Policy: 50 per tx, 300 per day, owner approval up to 500. Circuit breaker set to 60 mid-run.`,
    ``,
    `| # | Step | Expected | Result | Tx |`,
    `|---|---|---|---|---|`,
    ...rows.map((r, i) => `| ${i + 1} | ${r.step} | ${r.expect} | ${r.result} | ${r.link} |`),
    ``,
    `Final vault balance: **${fromBaseUnits(vault.balance, 6)} dUSDC**. The supplier received **${supplierBal.value.uiAmountString} dUSDC**. On-chain transaction records: **${records.length}**.`,
    ``,
  ].join("\n");
  fs.writeFileSync(REPORT, md);
  console.log(`\nReport written to ${REPORT}`);
  if (process.exitCode) console.error("Some expectations FAILED; see above.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
