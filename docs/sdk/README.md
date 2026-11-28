# RELAY TypeScript SDK quickstart

`@relay-protocol/sdk` wraps every RELAY Core instruction. Source: [`packages/sdk`](../../packages/sdk). It runs in Node and in the browser, and accepts any wallet-adapter wallet.

```bash
pnpm add @relay-protocol/sdk @solana/web3.js
```

## Owner: create an account and authorize an agent

```ts
import { Connection, PublicKey } from "@solana/web3.js";
import { RelayClient, KeypairWallet, toBaseUnits } from "@relay-protocol/sdk";

const connection = new Connection("https://api.devnet.solana.com", "confirmed");
const owner = new RelayClient(connection, new KeypairWallet(ownerKeypair)); // or a wallet-adapter wallet

const { executionAccount } = await owner.createExecutionAccount({ accountId: 0, guardian: coldWallet });
await owner.registerAsset(executionAccount, usdcMint);
await owner.deposit(executionAccount, usdcMint, toBaseUnits("1000", 6));

await owner.authorizeAgent({ executionAccount, agent: agentPubkey, label: "bookkeeper" });
await owner.addApprovedRecipient(executionAccount, agentPubkey, supplierWallet);
await owner.addApprovedProgram(executionAccount, agentPubkey); // SPL Token
await owner.configurePolicy({
  executionAccount, agent: agentPubkey, mint: usdcMint,
  maxPerTx: toBaseUnits("50", 6), dailyLimit: toBaseUnits("100", 6), approvalLimit: toBaseUnits("500", 6),
});
await owner.configureCircuitBreaker(executionAccount, usdcMint, toBaseUnits("300", 6)); // optional
```

## Agent: pay within limits

```ts
const agent = new RelayClient(connection, new KeypairWallet(agentKeypair));

const pre = await agent.preflightTransfer({ executionAccount, mint: usdcMint, recipient: supplierWallet, amount: toBaseUnits("20", 6) });
// pre.ok / pre.reason / pre.remainingAllowance / pre.canEscalate (advisory only)

const res = await agent.executeTransfer({
  executionAccount, mint: usdcMint, recipient: supplierWallet,
  amount: toBaseUnits("20", 6), purpose: "invoice #1042",
});
// res.outcome: "executed" | "blocked_by_breaker" | "rejected"
// res.error?.name e.g. "ExceedsPerTransactionLimit"; res.explorerUrl
```

**Always check `outcome`, not only `ok`.** A tripped circuit breaker returns `ok: true` with `outcome: "blocked_by_breaker"`. The program has to persist the account freeze, which a failed transaction can't do.

## Agent: ask for approval above the limit

```ts
const req = await agent.requestTransfer({ executionAccount, mint: usdcMint, recipient: supplierWallet,
  amount: toBaseUnits("80", 6), purpose: "annual license", ttlSeconds: 3600 });
// owner side:
await owner.approveRequest(req.request!); // or owner.denyRequest(...)
```

## Reading state

`fetchExecutionAccount`, `listExecutionAccounts(owner)`, `listVaults`, `listAgents`, `listPolicies`, `listRecords`, `listRequests`, `fetchRecord`, plus the PDA helpers `find*`. Rejected attempts aren't stored on-chain, because Solana reverts them. Use the RELAY Runtime indexer to see them.

## Errors

Owner helpers throw `RelayError` (`err.info.name`, `err.signature`). Agent helpers return the decoded error. `decodeRelayError(err, logs)` decodes anything from `meta.err`, logs or exceptions.
