// Read-only check: loads the demo Execution Account from Devnet through the SDK exactly as the
// Studio does (no signer, no transactions). Usage: pnpm --filter @relay-protocol/studio check:devnet [address]
import { Connection, PublicKey } from "@solana/web3.js";
import { fromBaseUnits, RelayClient, remainingAllowance } from "@relay-protocol/sdk";

const RPC = process.env.RELAY_RPC_URL ?? "https://api.devnet.solana.com";
const address = new PublicKey(process.argv[2] ?? "HsXk1tTskb3BVt4epEk6iDRYgXMcEKA5izB4sHjZgtnr");

const readOnly = {
  publicKey: PublicKey.default,
  signTransaction: async () => {
    throw new Error("read-only");
  },
  signAllTransactions: async () => {
    throw new Error("read-only");
  },
};

const relay = new RelayClient(new Connection(RPC, "confirmed"), readOnly);
const account = await relay.fetchExecutionAccount(address);
const [vaults, agents, policies, requests, records] = await Promise.all([
  relay.listVaults(address),
  relay.listAgents(address),
  relay.listPolicies(address),
  relay.listRequests(address),
  relay.listRecords(address),
]);
const now = BigInt(Math.floor(Date.now() / 1000));

console.log(`Execution Account ${address.toBase58()}  status=${account.status}  owner=${account.owner.toBase58()}  agents=${account.agentCount}`);
for (const v of vaults)
  console.log(`  vault mint=${v.mint.toBase58()} balance=${fromBaseUnits(v.balance, v.decimals)} executed=${fromBaseUnits(v.totalExecuted, v.decimals)} breaker=${fromBaseUnits(v.breakerLimit, v.decimals)}`);
for (const a of agents) console.log(`  agent ${a.label} ${a.agent.toBase58()} status=${a.status} recipients=${a.approvedRecipients.length} nextNonce=${a.nextNonce}`);
for (const p of policies) {
  const rem = remainingAllowance({ maxPerTx: p.maxPerTx, dailyLimit: p.dailyLimit }, { windowStart: p.windowStart, spentInWindow: p.spentInWindow }, now);
  console.log(`  policy max/tx=${fromBaseUnits(p.maxPerTx, p.decimals)} daily=${fromBaseUnits(p.dailyLimit, p.decimals)} approval=${fromBaseUnits(p.approvalLimit, p.decimals)} remaining=${fromBaseUnits(rem, p.decimals)}`);
}
console.log(`  requests=${requests.length}`);
for (const r of records) console.log(`  record ${r.outcome.padEnd(18)} amount=${r.amount} purpose="${r.purpose}"`);
console.log(`OK: ${vaults.length} vault(s), ${agents.length} agent(s), ${policies.length} policy(ies), ${requests.length} request(s), ${records.length} record(s)`);
