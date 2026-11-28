/**
 * Creates (or reuses) a persistent Devnet demo: an owner with an Execution Account holding
 * 1,000 dUSDC, an agent with limits (50 per tx, 100 per day, owner approval up to 500), and an
 * approved "supplier" recipient. Prints the MCP config to plug the agent into Claude.
 *
 *   RELAY_FUNDER_KEYPAIR=path/to/funded-devnet-keypair.json pnpm --filter @relay-protocol/examples setup
 *
 * Keys are stored in examples/.demo/ (gitignored). The agent key is the ONLY key the MCP server gets.
 */
import fs from "node:fs";
import path from "node:path";
import { createMint, getOrCreateAssociatedTokenAccount, mintTo } from "@solana/spl-token";
import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, SystemProgram, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import { explorerAddress, findExecutionAccount, keypairFromJson, KeypairWallet, RelayClient } from "@relay-protocol/sdk";

const RPC = process.env.RELAY_RPC_URL ?? "https://api.devnet.solana.com";
const FUNDER = process.env.RELAY_FUNDER_KEYPAIR ?? path.resolve("../target/deploy/devnet-deployer.json");
const DIR = path.resolve(".demo");
const U = 1_000_000n;
const connection = new Connection(RPC, "confirmed");

function key(name: string): Keypair {
  fs.mkdirSync(DIR, { recursive: true });
  const p = path.join(DIR, `${name}.json`);
  if (fs.existsSync(p)) return keypairFromJson(fs.readFileSync(p, "utf8"));
  const k = Keypair.generate();
  fs.writeFileSync(p, JSON.stringify(Array.from(k.secretKey)), { mode: 0o600 });
  return k;
}

async function topUp(funder: Keypair, to: PublicKey, sol: number) {
  const want = Math.round(sol * LAMPORTS_PER_SOL);
  const bal = await connection.getBalance(to);
  if (bal >= want) return;
  await sendAndConfirmTransaction(connection, new Transaction().add(SystemProgram.transfer({ fromPubkey: funder.publicKey, toPubkey: to, lamports: want - bal })), [funder]);
}

async function main() {
  const funder = keypairFromJson(fs.readFileSync(FUNDER, "utf8"));
  const owner = key("owner");
  const agent = key("agent");
  const supplier = key("supplier");
  await topUp(funder, owner.publicKey, 0.25);
  await topUp(funder, agent.publicKey, 0.1);

  const statePath = path.join(DIR, "demo.json");
  const state = fs.existsSync(statePath) ? JSON.parse(fs.readFileSync(statePath, "utf8")) : {};
  const ownerClient = new RelayClient(connection, new KeypairWallet(owner));

  let mint: PublicKey;
  if (state.mint) mint = new PublicKey(state.mint);
  else {
    mint = await createMint(connection, owner, owner.publicKey, null, 6);
    const ata = await getOrCreateAssociatedTokenAccount(connection, owner, mint, owner.publicKey);
    await mintTo(connection, owner, mint, ata.address, owner, 100_000n * U);
  }

  const ea = findExecutionAccount(owner.publicKey, 0);
  if (!(await connection.getAccountInfo(ea))) {
    await ownerClient.createExecutionAccount({ accountId: 0 });
    await ownerClient.registerAsset(ea, mint);
    await ownerClient.deposit(ea, mint, 1_000n * U);
    await ownerClient.authorizeAgent({ executionAccount: ea, agent: agent.publicKey, label: "claude-agent" });
    await ownerClient.addApprovedRecipient(ea, agent.publicKey, supplier.publicKey);
    await ownerClient.addApprovedProgram(ea, agent.publicKey);
    await ownerClient.configurePolicy({ executionAccount: ea, agent: agent.publicKey, mint, maxPerTx: 50n * U, dailyLimit: 100n * U, approvalLimit: 500n * U });
    console.log("Created demo Execution Account.");
  } else {
    console.log("Reusing existing demo Execution Account.");
  }

  const demo = {
    rpc: RPC,
    executionAccount: ea.toBase58(),
    mint: mint.toBase58(),
    owner: owner.publicKey.toBase58(),
    agent: agent.publicKey.toBase58(),
    supplier: supplier.publicKey.toBase58(),
  };
  fs.writeFileSync(statePath, JSON.stringify(demo, null, 2));

  const agentKeyPath = path.join(DIR, "agent.json");
  console.log(`\nExecution Account: ${demo.executionAccount}\n  ${explorerAddress(ea)}`);
  console.log(`dUSDC mint:        ${demo.mint}`);
  console.log(`Owner:             ${demo.owner}`);
  console.log(`Agent:             ${demo.agent}`);
  console.log(`Supplier:          ${demo.supplier}`);
  console.log(`\nMCP server config (Claude Desktop / Claude Code):\n`);
  console.log(
    JSON.stringify(
      {
        mcpServers: {
          relay: {
            command: "node",
            args: [path.resolve("../packages/mcp/dist/index.js")],
            env: {
              RELAY_AGENT_KEYPAIR: agentKeyPath,
              RELAY_EXECUTION_ACCOUNT: demo.executionAccount,
              RELAY_MINT: demo.mint,
              RELAY_RPC_URL: RPC,
              RELAY_ALLOW_FORCE_ONCHAIN: "true",
            },
          },
        },
      },
      null,
      2,
    ),
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
