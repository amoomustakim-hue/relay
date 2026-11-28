"use client";

import { RELAY_PROGRAM_ID } from "@relay-protocol/sdk";
import { Addr, Badge, Card, Code, KV, PageHeader } from "@/components/ui";
import { DEMO_EXECUTION_ACCOUNT, GITHUB_URL } from "@/lib/constants";

const SDK_EXAMPLE = `import { Connection, PublicKey } from "@solana/web3.js";
import { RelayClient, KeypairWallet, keypairFromJson, toBaseUnits, intentHash } from "@relay-protocol/sdk";
import fs from "node:fs";

const connection = new Connection("https://api.devnet.solana.com", "confirmed");
// The agent holds ONLY its own keypair. It can never exceed what the owner granted on-chain.
const agent = new KeypairWallet(keypairFromJson(fs.readFileSync("agent.json", "utf8")));
const relay = new RelayClient(connection, agent);

const executionAccount = new PublicKey(process.env.RELAY_EXECUTION_ACCOUNT!);
const mint = new PublicKey(process.env.RELAY_MINT!);
const recipient = new PublicKey("<approved recipient wallet>");
const reasoning = "Paying supplier invoice #1042 per procurement policy";

// Advisory check first (the program is still the authority).
const pre = await relay.preflightTransfer({ executionAccount, mint, recipient, amount: toBaseUnits("20", 6) });

const res = await relay.executeTransfer({
  executionAccount,
  mint,
  recipient,                       // an approved wallet owner
  amount: toBaseUnits("20", 6),
  purpose: "Invoice #1042, cloud credits",
  intentHash: intentHash(reasoning),
});
console.log(res.outcome, res.explorerUrl); // "executed" | "blocked_by_breaker" | "rejected"`;

const READ_EXAMPLE = `// Read-only: no signer needed for reads.
const accounts = await relay.listExecutionAccounts(owner);
const [vaults, agents, records] = await Promise.all([
  relay.listVaults(executionAccount),
  relay.listAgents(executionAccount),
  relay.listRecords(executionAccount),
]);`;

const MCP_CONFIG = `{
  "mcpServers": {
    "relay": {
      "command": "npx",
      "args": ["@relay-protocol/mcp"],
      "env": {
        "RELAY_AGENT_KEYPAIR": "/absolute/path/to/agent-keypair.json",
        "RELAY_EXECUTION_ACCOUNT": "<execution account address>",
        "RELAY_MINT": "<mint address>",
        "RELAY_RPC_URL": "https://api.devnet.solana.com"
      }
    }
  }
}`;

const CLI_USAGE = `# Build from a clone of the repo (see cli/README.md)
pnpm install
pnpm --filter @relay-protocol/sdk build && pnpm --filter @relay-protocol/cli build

# Owner
relay account create --guardian <guardian>
relay account register-asset <ea> <mint>
relay account deposit <ea> <mint> 1000
relay agent authorize <ea> <agent> --label payroll-bot
relay agent allow-recipient <ea> <agent> <supplierWallet>
relay agent allow-program <ea> <agent>
relay policy set <ea> <agent> <mint> --max-per-tx 50 --daily 300 --approval 500

# Agent
relay --keypair agent.json execute <ea> <mint> <recipient> 20 --purpose "invoice #1042"`;

export default function DeveloperPage() {
  return (
    <>
      <PageHeader title="Developer" subtitle="Integrate RELAY from agents, backends and tools." />
      <div className="space-y-6">
        <Card title="Program">
          <KV
            rows={[
              ["RELAY Core", <Addr key="p" value={RELAY_PROGRAM_ID} />],
              ["Cluster", <Badge key="c" tone="warn">devnet</Badge>],
              ["Demo account", <Addr key="d" value={DEMO_EXECUTION_ACCOUNT} />],
              [
                "Source",
                <a key="g" href={GITHUB_URL} target="_blank" rel="noreferrer" className="font-mono text-[12.5px] text-accent hover:underline">
                  {GITHUB_URL.replace("https://", "")} ↗
                </a>,
              ],
              ["Audit status", <span key="a" className="text-warn">Not audited. Devnet only.</span>],
            ]}
          />
        </Card>

        <Card title="TypeScript SDK">
          <div className="space-y-4">
            <Code lang="shell">npm i @relay-protocol/sdk @solana/web3.js</Code>
            <Code lang="typescript">{SDK_EXAMPLE}</Code>
            <Code lang="typescript">{READ_EXAMPLE}</Code>
            <p className="text-xs text-muted">
              Owner actions (createExecutionAccount, registerAsset, authorizeAgent, configurePolicy, approveRequest, …) throw a <span className="font-mono">RelayError</span> with the decoded
              program error. Agent actions return a result object with <span className="font-mono">ok</span>, <span className="font-mono">landed</span> and{" "}
              <span className="font-mono">error</span>. In the browser, pass any wallet-adapter wallet as the signer.
            </p>
          </div>
        </Card>

        <Card title="MCP server (agent tools)">
          <div className="space-y-3">
            <p className="text-sm text-muted">
              Local stdio MCP server for LLM agents. It is configured with the agent keypair <em>path</em> and never receives owner keys.
            </p>
            <Code lang="json">{MCP_CONFIG}</Code>
          </div>
        </Card>

        <Card title="CLI">
          <Code lang="shell">{CLI_USAGE}</Code>
        </Card>
      </div>
    </>
  );
}
