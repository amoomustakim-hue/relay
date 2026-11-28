// Generates parity fixtures for the Python SDK from the built TypeScript SDK.
//
//   pnpm install && pnpm --filter @relay-protocol/sdk build
//   node packages/python/tests/fixtures/gen.mjs
//
// Writes packages/python/tests/fixtures/ts_parity.json. Everything here is computed offline with
// deterministic dummy keys: no RPC calls are made and no transactions are signed.
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "../../../..");
const sdkDir = join(repo, "packages/sdk");
const req = createRequire(join(sdkDir, "package.json"));
const load = (spec) => import(pathToFileURL(req.resolve(spec)).href);

const sdk = await import(pathToFileURL(join(sdkDir, "dist/index.js")).href);
const web3 = await load("@solana/web3.js");
const anchor = await load("@anchor-lang/core");
const { Keypair, PublicKey, Connection, SystemProgram } = web3;
const BN = anchor.BN ?? anchor.default?.BN;
const spl = await load("@solana/spl-token");
const { TOKEN_PROGRAM_ID, ASSOCIATED_TOKEN_PROGRAM_ID: ATA_PROGRAM_ID } = spl;

/** Deterministic dummy key #i (never funded, never used to sign anything real). */
const key = (i) => Keypair.fromSeed(Uint8Array.from({ length: 32 }, () => i)).publicKey;
const b58 = (k) => k.toBase58();

const owner = key(1);
const agent = key(2);
const mint = key(3);
const recipient = key(4);
const guardian = key(5);
const payer = key(6);
const destination = key(7);
const rentPayer = key(8);
const newOwner = key(9);

const client = new sdk.RelayClient(new Connection("http://127.0.0.1:1"), new sdk.KeypairWallet(Keypair.generate()));
const program = client.program;

// ---------------------------------------------------------------- PDAs
const ea = sdk.findExecutionAccount(owner, 0n);
const ea7 = sdk.findExecutionAccount(owner, 7n);
const auth = sdk.findAgentAuthorization(ea, agent);
const pdas = {
  inputs: { owner: b58(owner), agent: b58(agent), mint: b58(mint) },
  execution_account_0: b58(ea),
  execution_account_7: b58(ea7),
  execution_account_max: b58(sdk.findExecutionAccount(owner, 18446744073709551615n)),
  vault: b58(sdk.findVault(ea, mint)),
  vault_token_account: b58(sdk.findVaultTokenAccount(ea, mint)),
  agent_authorization: b58(auth),
  policy: b58(sdk.findPolicy(auth, mint)),
  record_0: b58(sdk.findRecord(auth, 0n)),
  record_5: b58(sdk.findRecord(auth, 5n)),
  request_3: b58(sdk.findRequest(auth, 3n)),
};

// ---------------------------------------------------------------- instructions
const requestId = Array.from({ length: 16 }, (_, i) => i + 1);
const purpose = sdk.encodePurpose("invoice #1042");
const ih = sdk.intentHash("pay the supplier for invoice 1042");
const policy = sdk.findPolicy(auth, mint);
const vault = sdk.findVault(ea, mint);
const vaultAta = sdk.findVaultTokenAccount(ea, mint);
const record = sdk.findRecord(auth, 5n);
const request = sdk.findRequest(auth, 5n);

const cases = [
  ["initialize_execution_account", { account_id: 7, guardian: b58(guardian), creator: b58(owner) },
    program.methods.initializeExecutionAccount(new BN(7), guardian)
      .accountsStrict({ creator: owner, executionAccount: ea7, systemProgram: SystemProgram.programId })],
  ["initialize_execution_account", { account_id: 0, guardian: null, creator: b58(owner) },
    program.methods.initializeExecutionAccount(new BN(0), null)
      .accountsStrict({ creator: owner, executionAccount: ea, systemProgram: SystemProgram.programId })],
  ["update_execution_account", { owner: b58(owner), execution_account: b58(ea), guardian: b58(guardian) },
    program.methods.updateExecutionAccount(guardian).accountsStrict({ owner, executionAccount: ea })],
  ["suspend_execution_account", { authority: b58(guardian), execution_account: b58(ea) },
    program.methods.suspendExecutionAccount().accountsStrict({ authority: guardian, executionAccount: ea })],
  ["reactivate_execution_account", { owner: b58(owner), execution_account: b58(ea) },
    program.methods.reactivateExecutionAccount().accountsStrict({ owner, executionAccount: ea })],
  ["propose_owner", { owner: b58(owner), execution_account: b58(ea), new_owner: b58(newOwner) },
    program.methods.proposeOwner(newOwner).accountsStrict({ owner, executionAccount: ea })],
  ["accept_owner", { new_owner: b58(newOwner), execution_account: b58(ea) },
    program.methods.acceptOwner().accountsStrict({ newOwner, executionAccount: ea })],
  ["register_asset", { owner: b58(owner), execution_account: b58(ea), mint: b58(mint) },
    program.methods.registerAsset().accountsStrict({
      owner, executionAccount: ea, mint, vault, vaultTokenAccount: vaultAta,
      tokenProgram: TOKEN_PROGRAM_ID, associatedTokenProgram: ATA_PROGRAM_ID, systemProgram: SystemProgram.programId,
    })],
  ["deposit", { depositor: b58(owner), execution_account: b58(ea), mint: b58(mint), amount: "1000000000", source: b58(destination) },
    program.methods.deposit(new BN("1000000000")).accountsStrict({
      depositor: owner, executionAccount: ea, vault, mint, vaultTokenAccount: vaultAta,
      depositorTokenAccount: destination, tokenProgram: TOKEN_PROGRAM_ID,
    })],
  ["withdraw", { owner: b58(owner), execution_account: b58(ea), mint: b58(mint), amount: "18446744073709551615", destination: b58(destination) },
    program.methods.withdraw(new BN("18446744073709551615")).accountsStrict({
      owner, executionAccount: ea, vault, mint, vaultTokenAccount: vaultAta, destination, tokenProgram: TOKEN_PROGRAM_ID,
    })],
  ["configure_circuit_breaker", { owner: b58(owner), execution_account: b58(ea), mint: b58(mint), limit: "60000000" },
    program.methods.configureCircuitBreaker(new BN(60_000_000)).accountsStrict({ owner, executionAccount: ea, vault })],
  ["authorize_agent", { owner: b58(owner), execution_account: b58(ea), agent: b58(agent), label: "procurement-bot", allowed_ops: 1, expires_at: "1893456000" },
    program.methods.authorizeAgent(agent, sdk.encodeLabel("procurement-bot"), 1, new BN(1893456000)).accountsStrict({
      owner, executionAccount: ea, agentAuthorization: auth, systemProgram: SystemProgram.programId,
    })],
  ["authorize_agent", { owner: b58(owner), execution_account: b58(ea), agent: b58(agent), label: "agent", allowed_ops: 1, expires_at: null },
    program.methods.authorizeAgent(agent, sdk.encodeLabel("agent"), 1, null).accountsStrict({
      owner, executionAccount: ea, agentAuthorization: auth, systemProgram: SystemProgram.programId,
    })],
  ["update_agent", { owner: b58(owner), execution_account: b58(ea), agent: b58(agent), allowed_ops: 1, expires_at: "-5" },
    program.methods.updateAgent(1, new BN(-5)).accountsStrict({ owner, executionAccount: ea, agentAuthorization: auth })],
  ["add_approved_recipient", { owner: b58(owner), execution_account: b58(ea), agent: b58(agent), recipient: b58(recipient) },
    program.methods.addApprovedRecipient(recipient).accountsStrict({ owner, executionAccount: ea, agentAuthorization: auth })],
  ["remove_approved_recipient", { owner: b58(owner), execution_account: b58(ea), agent: b58(agent), recipient: b58(recipient) },
    program.methods.removeApprovedRecipient(recipient).accountsStrict({ owner, executionAccount: ea, agentAuthorization: auth })],
  ["add_approved_program", { owner: b58(owner), execution_account: b58(ea), agent: b58(agent), program: b58(TOKEN_PROGRAM_ID) },
    program.methods.addApprovedProgram(TOKEN_PROGRAM_ID).accountsStrict({ owner, executionAccount: ea, agentAuthorization: auth })],
  ["remove_approved_program", { owner: b58(owner), execution_account: b58(ea), agent: b58(agent), program: b58(TOKEN_PROGRAM_ID) },
    program.methods.removeApprovedProgram(TOKEN_PROGRAM_ID).accountsStrict({ owner, executionAccount: ea, agentAuthorization: auth })],
  ["configure_policy", { owner: b58(owner), execution_account: b58(ea), agent: b58(agent), mint: b58(mint), max_per_tx: "50000000", daily_limit: "300000000", approval_limit: "500000000" },
    program.methods.configurePolicy(new BN(50_000_000), new BN(300_000_000), new BN(500_000_000)).accountsStrict({
      owner, executionAccount: ea, agentAuthorization: auth, vault, mint, executionPolicy: policy, systemProgram: SystemProgram.programId,
    })],
  ["update_spending_limit", { owner: b58(owner), execution_account: b58(ea), agent: b58(agent), mint: b58(mint), max_per_tx: "1", daily_limit: "2", approval_limit: "0" },
    program.methods.updateSpendingLimit(new BN(1), new BN(2), new BN(0)).accountsStrict({
      owner, executionAccount: ea, agentAuthorization: auth, executionPolicy: policy,
    })],
  ["revoke_agent", { authority: b58(guardian), execution_account: b58(ea), agent: b58(agent) },
    program.methods.revokeAgent().accountsStrict({ authority: guardian, executionAccount: ea, agentAuthorization: auth })],
  ["renounce_agent", { agent: b58(agent), execution_account: b58(ea) },
    program.methods.renounceAgent().accountsStrict({ agent, agentAuthorization: auth })],
  ["execute_transfer", {
      agent: b58(agent), payer: b58(payer), execution_account: b58(ea), mint: b58(mint), destination: b58(destination),
      amount: "20000000", nonce: "5", request_id: Buffer.from(requestId).toString("hex"), purpose: "invoice #1042",
      intent_hash: Buffer.from(ih).toString("hex"),
    },
    program.methods.executeTransfer(new BN(20_000_000), new BN(5), requestId, purpose, ih).accountsStrict({
      agent, payer, executionAccount: ea, agentAuthorization: auth, executionPolicy: policy, vault, mint,
      vaultTokenAccount: vaultAta, destination, transactionRecord: record, tokenProgram: TOKEN_PROGRAM_ID,
      systemProgram: SystemProgram.programId,
    })],
  ["request_transfer", {
      agent: b58(agent), payer: b58(payer), execution_account: b58(ea), mint: b58(mint), destination: b58(destination),
      amount: "80000000", nonce: "5", request_id: Buffer.from(requestId).toString("hex"), purpose: "invoice #1042",
      intent_hash: Buffer.alloc(32).toString("hex"), ttl_seconds: 86400,
    },
    program.methods.requestTransfer(new BN(80_000_000), new BN(5), requestId, purpose, sdk.ZERO_HASH, 86400).accountsStrict({
      agent, payer, executionAccount: ea, agentAuthorization: auth, executionPolicy: policy, vault, mint,
      vaultTokenAccount: vaultAta, destination, executionRequest: request, tokenProgram: TOKEN_PROGRAM_ID,
      systemProgram: SystemProgram.programId,
    })],
  ["approve_request", {
      owner: b58(owner), execution_account: b58(ea), agent_authorization: b58(auth), mint: b58(mint),
      destination: b58(destination), nonce: "5", rent_payer: b58(rentPayer),
    },
    program.methods.approveRequest().accountsStrict({
      owner, executionAccount: ea, agentAuthorization: auth, executionPolicy: policy, vault, mint,
      vaultTokenAccount: vaultAta, destination, executionRequest: request, transactionRecord: record,
      rentPayer, tokenProgram: TOKEN_PROGRAM_ID, systemProgram: SystemProgram.programId,
    })],
  ["deny_request", { authority: b58(guardian), execution_account: b58(ea), execution_request: b58(request), rent_payer: b58(rentPayer) },
    program.methods.denyRequest().accountsStrict({ authority: guardian, executionAccount: ea, executionRequest: request, rentPayer })],
  ["close_transaction_record", { owner: b58(owner), execution_account: b58(ea), transaction_record: b58(record), rent_payer: b58(rentPayer) },
    program.methods.closeTransactionRecord().accountsStrict({ owner, executionAccount: ea, transactionRecord: record, rentPayer })],
];

const instructions = [];
for (const [name, inputs, builder] of cases) {
  const ix = await builder.instruction();
  instructions.push({
    name,
    inputs,
    program_id: b58(ix.programId),
    data: Buffer.from(ix.data).toString("hex"),
    keys: ix.keys.map((k) => ({ pubkey: b58(k.pubkey), is_signer: k.isSigner, is_writable: k.isWritable })),
  });
}
const covered = new Set(instructions.map((i) => i.name));
const missing = sdk.IDL.instructions.map((i) => i.name).filter((n) => !covered.has(n));
if (missing.length) throw new Error(`instructions without fixtures: ${missing.join(", ")}`);

// ---------------------------------------------------------------- accounts (Anchor coder encodes)
const zeros = (n) => Array(n).fill(0);
const accounts = [];
const encodeAccount = async (name, value) => {
  const buf = await program.coder.accounts.encode(name[0].toLowerCase() + name.slice(1), value);
  return Buffer.from(buf).toString("hex");
};
accounts.push({
  name: "ExecutionAccount",
  data: await encodeAccount("ExecutionAccount", {
    version: 1, bump: 254, creator: owner, accountId: new BN(7), owner: newOwner, pendingOwner: null, guardian,
    status: { suspended: {} }, agentCount: 3, createdAt: new BN(1764333479), updatedAt: new BN(-1), reserved: zeros(64),
  }),
  expected: {
    version: 1, bump: 254, creator: b58(owner), account_id: 7, owner: b58(newOwner), pending_owner: null,
    guardian: b58(guardian), status: "suspended", agent_count: 3, created_at: 1764333479, updated_at: -1,
  },
});
accounts.push({
  name: "AgentAuthorization",
  data: await encodeAccount("AgentAuthorization", {
    version: 1, bump: 200, executionAccount: ea, agent, label: sdk.encodeLabel("procurement-bot"), status: { revoked: {} },
    allowedOps: 1, approvedPrograms: [TOKEN_PROGRAM_ID], approvedRecipients: [recipient, destination],
    expiresAt: new BN(1893456000), nextNonce: new BN(9), lastExecutedAt: new BN(1764333500), createdAt: new BN(1764333400),
    reserved: zeros(32),
  }),
  expected: {
    version: 1, bump: 200, execution_account: b58(ea), agent: b58(agent), label: "procurement-bot", status: "revoked",
    allowed_ops: 1, approved_programs: [b58(TOKEN_PROGRAM_ID)], approved_recipients: [b58(recipient), b58(destination)],
    expires_at: 1893456000, next_nonce: 9, last_executed_at: 1764333500, created_at: 1764333400,
  },
});
accounts.push({
  name: "VaultAccount",
  data: await encodeAccount("VaultAccount", {
    version: 1, bump: 251, executionAccount: ea, mint, tokenAccount: vaultAta, decimals: 6, enabled: true,
    totalDeposited: new BN("1000000000"), totalWithdrawn: new BN(0), totalExecuted: new BN("340282366920938463463374607431768211455"),
    totalShares: new BN(0), breakerLimit: new BN(60_000_000), breakerWindowStart: new BN(1764333000), breakerSpent: new BN(50_000_000),
    reserved: zeros(32),
  }),
  expected: {
    version: 1, bump: 251, execution_account: b58(ea), mint: b58(mint), token_account: b58(vaultAta), decimals: 6,
    enabled: true, total_deposited: "1000000000", total_withdrawn: "0",
    total_executed: "340282366920938463463374607431768211455", breaker_limit: 60000000,
    breaker_window_start: 1764333000, breaker_spent: 50000000,
  },
});

// ---------------------------------------------------------------- encoding helpers
const encoding = {
  purpose: { input: "invoice #1042", bytes: Buffer.from(purpose).toString("hex") },
  label: { input: "procurement-bot", bytes: Buffer.from(sdk.encodeLabel("procurement-bot")).toString("hex") },
  intent_hash: { input: "pay the supplier for invoice 1042", hex: Buffer.from(ih).toString("hex") },
  request_id: { bytes: Buffer.from(requestId).toString("hex"), string: sdk.requestIdToString(requestId) },
  base_units: [
    ["12.5", 6, sdk.toBaseUnits("12.5", 6).toString()],
    ["850", 6, sdk.toBaseUnits("850", 6).toString()],
    ["0.000001", 6, sdk.toBaseUnits("0.000001", 6).toString()],
    ["7", 0, sdk.toBaseUnits("7", 0).toString()],
  ],
  from_base_units: [
    ["12500000", 6, sdk.fromBaseUnits(12500000n, 6)],
    ["850000000", 6, sdk.fromBaseUnits(850000000n, 6)],
    ["1", 6, sdk.fromBaseUnits(1n, 6)],
    ["0", 6, sdk.fromBaseUnits(0n, 6)],
  ],
};

const out = { program_id: b58(sdk.RELAY_PROGRAM_ID), pdas, instructions, accounts, encoding };
const file = join(here, "ts_parity.json");
writeFileSync(file, JSON.stringify(out, null, 2) + "\n");
console.log(`wrote ${file}: ${instructions.length} instructions, ${accounts.length} accounts`);
