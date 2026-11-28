// Read-only check of the /try sandbox transaction plan. Nothing is signed or sent: transactions
// are only serialized (size check) and SIMULATED with sigVerify=false against Devnet.
//
//   pnpm --filter @relay-protocol/examples exec tsx ../apps/studio/scripts/check-sandbox-plan.mts
//
// 1. Fresh sandbox for a funded Devnet address (no key needed for simulation): plan has 3
//    transactions; transaction 1 (mint + Execution Account + agent gas) is simulated.
// 2. The agent-permission instructions (transaction 3) are simulated against the existing demo
//    account, using its real owner as the (unsigned) fee payer and a fresh agent key.
import { Connection, Keypair, PublicKey, Transaction, TransactionMessage, VersionedTransaction } from "@solana/web3.js";
import { KeypairWallet, RelayClient } from "@relay-protocol/sdk";
import { detectSandbox, newSandbox, planSetup, SandboxRecord, SetupGroup } from "../src/lib/sandbox.ts";

const RPC = process.env.RELAY_RPC_URL ?? "https://api.devnet.solana.com";
const connection = new Connection(RPC, "confirmed");
const client = new RelayClient(connection, new KeypairWallet(Keypair.generate()));

const DEMO_EA = "HsXk1tTskb3BVt4epEk6iDRYgXMcEKA5izB4sHjZgtnr";
const DEMO_MINT = "9yaLbJwvGJ92xiLH1GPSRHCSETUJ6NHSoSXtYGkGAvjr";

async function simulate(label: string, feePayer: PublicKey, g: SetupGroup) {
  const { blockhash } = await connection.getLatestBlockhash();
  const tx = new Transaction({ feePayer, recentBlockhash: blockhash }).add(...g.ixs);
  const size = tx.serialize({ requireAllSignatures: false, verifySignatures: false }).length;
  const vtx = new VersionedTransaction(new TransactionMessage({ payerKey: feePayer, recentBlockhash: blockhash, instructions: g.ixs }).compileToLegacyMessage());
  const sim = await connection.simulateTransaction(vtx, { sigVerify: false, replaceRecentBlockhash: true });
  const err = sim.value.err;
  console.log(`${label}: ${g.ixs.length} ix, ${size} bytes (limit 1232), simulation ${err ? `FAILED ${JSON.stringify(err)}` : "OK"}, ${sim.value.unitsConsumed ?? "?"} CU`);
  if (err) console.log((sim.value.logs ?? []).slice(-8).join("\n"));
  return !err;
}

// A funded Devnet address to stand in as the sandbox owner (simulation only, no key involved).
const funded = new PublicKey(process.argv[2] ?? "4ekZ5x8T8AKoizhiLVbpPwXj5HQPaTPRF47TBkT279Kg");

const rec = await newSandbox(client, funded);
const state = await detectSandbox(client, rec);
const plan = await planSetup(client, rec, state);
console.log(`fresh sandbox for ${funded.toBase58()}: account id ${rec.accountId}, ${plan.length} transaction(s)`);
for (const g of plan) console.log(`  - ${g.title}: ${g.steps.join("; ")}`);
let ok = await simulate("tx1", funded, plan[0]);
for (const [i, g] of plan.slice(1).entries()) {
  const size = new Transaction({ feePayer: funded, recentBlockhash: PublicKey.default.toBase58() }).add(...g.ixs).serialize({ requireAllSignatures: false, verifySignatures: false }).length;
  console.log(`tx${i + 2}: ${g.ixs.length} ix, ${size} bytes (not simulated: depends on tx1)`);
  ok &&= size <= 1232;
}

// Agent-permission group against the existing demo account (vault + mint already exist).
const demo = await client.fetchExecutionAccount(new PublicKey(DEMO_EA));
const demoRec: SandboxRecord = { ...rec, owner: demo.owner.toBase58(), executionAccount: DEMO_EA, mint: DEMO_MINT, agent: Keypair.generate().publicKey.toBase58() };
const demoState = await detectSandbox(client, demoRec);
const demoPlan = (await planSetup(client, demoRec, { ...demoState, agentLamports: 10 ** 9 })).filter((g) => g.title.startsWith("Agent"));
ok = (await simulate("tx3 (agent permissions on demo account)", demo.owner, demoPlan[0])) && ok;

// Vault group: register another existing SPL mint (the smoke-test dUSDC) on the demo account.
// The deposit is dropped because the demo owner holds none of that mint.
const otherMint = "8aYUnjjsonakBfx562YCAjD7cNMPNDfMb8HhJhokJPUg";
const vRec: SandboxRecord = { ...demoRec, mint: otherMint };
const vState = await detectSandbox(client, vRec);
const vPlan = (await planSetup(client, vRec, { ...vState, mintExists: true, ownerTokenBalance: 0n, agentLamports: 10 ** 9 })).filter((g) => g.title.startsWith("Vault"));
ok = (await simulate("tx2 (register asset on demo account)", demo.owner, vPlan[0])) && ok;
console.log(ok ? "OK" : "FAILED");
process.exit(ok ? 0 : 1);
