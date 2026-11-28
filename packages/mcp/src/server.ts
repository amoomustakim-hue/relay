/**
 * RELAY MCP server: structured, restricted tools for AI agents.
 *
 * Security model:
 * - The server holds ONLY an agent keypair. It cannot configure policies, withdraw, approve its
 *   own requests or touch any account it is not authorized on: those need the owner's signature.
 * - Every tool that moves value is enforced by the RELAY program on-chain. The preflight here is
 *   advisory (to explain decisions); the program is the authority.
 * - There is no tool that signs arbitrary transactions or exposes the private key.
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { getMint } from "@solana/spl-token";
import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import {
  decodeRelayError,
  explorerAddress,
  explorerTx,
  fromBaseUnits,
  intentHash,
  KeypairWallet,
  RelayClient,
  remainingAllowance,
  toBaseUnits,
  type Cluster,
} from "@relay-protocol/sdk";
import { z } from "zod";

export interface RelayMcpConfig {
  rpcUrl: string;
  cluster: Cluster;
  agent: Keypair;
  defaultExecutionAccount?: PublicKey;
  defaultMint?: PublicKey;
  /** Demo only: lets `execute_permitted_transfer` send a transfer the preflight predicts will fail, so the rejection lands on-chain. */
  allowForceOnchain: boolean;
}

/** JSON.stringify that handles bigint and PublicKey. */
export function toJson(v: unknown): string {
  return JSON.stringify(
    v,
    (_k, x) => (typeof x === "bigint" ? x.toString() : x instanceof PublicKey ? x.toBase58() : x),
    2,
  );
}

const text = (v: unknown) => ({ content: [{ type: "text" as const, text: typeof v === "string" ? v : toJson(v) }] });
const fail = (message: string, details?: unknown) => ({
  isError: true,
  content: [{ type: "text" as const, text: details ? `${message}\n${toJson(details)}` : message }],
});

export function createRelayMcpServer(cfg: RelayMcpConfig): McpServer {
  const connection = new Connection(cfg.rpcUrl, "confirmed");
  const client = new RelayClient(connection, new KeypairWallet(cfg.agent), { cluster: cfg.cluster });
  const me = cfg.agent.publicKey;
  const decimalsCache = new Map<string, number>();

  const pk = (v: string | undefined, fallback: PublicKey | undefined, what: string): PublicKey => {
    if (v) return new PublicKey(v);
    if (fallback) return fallback;
    throw new Error(`${what} is required (no default configured)`);
  };
  const decimals = async (mint: PublicKey) => {
    const k = mint.toBase58();
    if (!decimalsCache.has(k)) decimalsCache.set(k, (await getMint(connection, mint)).decimals);
    return decimalsCache.get(k)!;
  };

  const server = new McpServer(
    { name: "relay", version: "0.1.0" },
    {
      instructions:
        "RELAY gives you a restricted spending allowance from an Execution Account on Solana. " +
        "Always call inspect_agent_permissions before paying. Every payment needs a short purpose. " +
        "If an amount exceeds your per-transaction limit but is within your approval limit, use create_execution_request " +
        "and tell the human it awaits owner approval. Never retry a rejected payment with tricks: rejections are enforced on-chain.",
    },
  );

  const accountArg = { execution_account: z.string().optional().describe("Execution Account address (defaults to the configured one)") };
  const mintArg = { mint: z.string().optional().describe("Token mint address (defaults to the configured one)") };

  server.registerTool(
    "list_execution_accounts",
    {
      title: "List Execution Accounts",
      description: "List the RELAY Execution Accounts this agent is authorized on, with authorization status.",
      inputSchema: {},
    },
    async () => {
      const auths = await client.program.account.agentAuthorization.all([
        { memcmp: { offset: 8 + 1 + 1 + 32, bytes: me.toBase58() } },
      ]);
      return text({
        agent: me,
        accounts: auths.map((a) => ({
          execution_account: a.account.executionAccount,
          authorization: a.publicKey,
          status: Object.keys(a.account.status)[0],
        })),
      });
    },
  );

  server.registerTool(
    "inspect_execution_account",
    {
      title: "Inspect Execution Account",
      description: "Show an Execution Account's owner, status, vault balances and number of agents.",
      inputSchema: { ...accountArg },
    },
    async ({ execution_account }) => {
      const ea = pk(execution_account, cfg.defaultExecutionAccount, "execution_account");
      const [info, vaults] = await Promise.all([client.fetchExecutionAccount(ea), client.listVaults(ea)]);
      return text({
        ...info,
        explorer: explorerAddress(ea, cfg.cluster),
        vaults: vaults.map((v) => ({ mint: v.mint, balance: fromBaseUnits(v.balance, v.decimals), enabled: v.enabled })),
      });
    },
  );

  server.registerTool(
    "get_account_balance",
    {
      title: "Get vault balance",
      description: "Get the Execution Account's vault balance for a token, in token units.",
      inputSchema: { ...accountArg, ...mintArg },
    },
    async ({ execution_account, mint }) => {
      const ea = pk(execution_account, cfg.defaultExecutionAccount, "execution_account");
      const m = pk(mint, cfg.defaultMint, "mint");
      const v = await client.fetchVault(ea, m);
      return text({ mint: m, balance: fromBaseUnits(v.balance, v.decimals), base_units: v.balance });
    },
  );

  server.registerTool(
    "inspect_agent_permissions",
    {
      title: "Inspect my permissions",
      description:
        "Show what THIS agent may do: status, expiry, approved recipients and programs, per-transaction and daily limits, " +
        "remaining allowance right now, approval (escalation) limit, and circuit-breaker state.",
      inputSchema: { ...accountArg, ...mintArg },
    },
    async ({ execution_account, mint }) => {
      const ea = pk(execution_account, cfg.defaultExecutionAccount, "execution_account");
      const m = pk(mint, cfg.defaultMint, "mint");
      const [acct, agent, policy, vault, d] = await Promise.all([
        client.fetchExecutionAccount(ea),
        client.fetchAgent(ea, me),
        client.fetchPolicy(ea, me, m),
        client.fetchVault(ea, m),
        decimals(m),
      ]);
      const now = BigInt(Math.floor(Date.now() / 1000));
      const remaining = remainingAllowance(
        { maxPerTx: policy.maxPerTx, dailyLimit: policy.dailyLimit },
        { windowStart: policy.windowStart, spentInWindow: policy.spentInWindow },
        now,
      );
      const f = (x: bigint) => fromBaseUnits(x, d);
      return text({
        agent: me,
        account_status: acct.status,
        authorization_status: agent.status,
        expires_at: agent.expiresAt ? new Date(Number(agent.expiresAt) * 1000).toISOString() : null,
        approved_recipients: agent.approvedRecipients,
        approved_programs: agent.approvedPrograms,
        limits: {
          max_per_transaction: f(policy.maxPerTx),
          daily_limit: f(policy.dailyLimit),
          spent_in_current_window: f(policy.spentInWindow),
          remaining_allowance_now: f(remaining),
          approval_limit: policy.approvalLimit > 0n ? f(policy.approvalLimit) : "escalation disabled",
        },
        circuit_breaker: vault.breakerLimit > 0n ? { limit: f(vault.breakerLimit), spent: f(vault.breakerSpent) } : "disabled",
        vault_balance: f(vault.balance),
        next_nonce: agent.nextNonce,
      });
    },
  );

  const transferArgs = {
    recipient: z.string().describe("Recipient WALLET address (must be on your approved list)"),
    amount: z.string().regex(/^\d+(\.\d+)?$/).describe("Amount in token units, e.g. \"20\" or \"12.5\""),
    purpose: z.string().min(1).max(64).describe("Short reason stored on-chain, e.g. \"invoice #1042\""),
    reasoning: z.string().optional().describe("Optional longer reasoning; only its SHA-256 hash is stored on-chain"),
    ...accountArg,
    ...mintArg,
  };

  server.registerTool(
    "execute_permitted_transfer",
    {
      title: "Pay within my permissions",
      description:
        "Transfer tokens from the Execution Account to an approved recipient within this agent's limits. " +
        "Runs an advisory preflight first; if it predicts a rejection, nothing is sent and the reason is returned " +
        "(use create_execution_request when escalation is possible). The RELAY program enforces all rules on-chain.",
      inputSchema: {
        ...transferArgs,
        force_onchain: z
          .boolean()
          .optional()
          .describe("Demo only (server must allow it): send even if the preflight predicts rejection, to prove on-chain enforcement"),
      },
    },
    async ({ recipient, amount, purpose, reasoning, execution_account, mint, force_onchain }) => {
      const ea = pk(execution_account, cfg.defaultExecutionAccount, "execution_account");
      const m = pk(mint, cfg.defaultMint, "mint");
      const to = new PublicKey(recipient);
      const d = await decimals(m);
      const base = toBaseUnits(amount, d);
      const pre = await client.preflightTransfer({ executionAccount: ea, mint: m, recipient: to, amount: base });
      const force = force_onchain === true && cfg.allowForceOnchain;
      if (!pre.ok && !force) {
        return text({
          sent: false,
          predicted_rejection: pre.reason,
          remaining_allowance: fromBaseUnits(pre.remainingAllowance, d),
          can_request_owner_approval: pre.canEscalate,
          note: "Nothing was sent. The RELAY program would reject this on-chain.",
        });
      }
      const res = await client.executeTransfer({
        executionAccount: ea,
        mint: m,
        recipient: to,
        amount: base,
        purpose,
        intentHash: reasoning ? intentHash(reasoning) : undefined,
        skipPreflight: force,
      });
      return text({
        sent: true,
        outcome: res.outcome,
        ok: res.ok,
        landed_on_chain: res.landed,
        error: res.error,
        signature: res.signature,
        explorer: res.explorerUrl,
        record: res.record,
        note:
          res.outcome === "blocked_by_breaker"
            ? "The account-wide circuit breaker tripped: no tokens moved and the account is now FROZEN until the owner acts."
            : res.ok
              ? "Confirmed on Solana."
              : "Rejected by the RELAY program on-chain.",
      });
    },
  );

  server.registerTool(
    "create_execution_request",
    {
      title: "Ask the owner to approve a payment",
      description:
        "For amounts above your per-transaction limit but within your approval limit: create an on-chain request. " +
        "No tokens move until the owner approves it. Tell the human it is awaiting approval.",
      inputSchema: {
        ...transferArgs,
        ttl_seconds: z.number().int().min(60).max(604800).optional().describe("How long the request stays valid (default 24h)"),
      },
    },
    async ({ recipient, amount, purpose, reasoning, execution_account, mint, ttl_seconds }) => {
      const ea = pk(execution_account, cfg.defaultExecutionAccount, "execution_account");
      const m = pk(mint, cfg.defaultMint, "mint");
      const d = await decimals(m);
      const res = await client.requestTransfer({
        executionAccount: ea,
        mint: m,
        recipient: new PublicKey(recipient),
        amount: toBaseUnits(amount, d),
        purpose,
        intentHash: reasoning ? intentHash(reasoning) : undefined,
        ttlSeconds: ttl_seconds,
      });
      return text({
        ok: res.ok,
        request: res.request,
        status: res.ok ? "awaiting_owner_approval" : "rejected",
        error: res.error,
        signature: res.signature,
        explorer: res.explorerUrl,
      });
    },
  );

  server.registerTool(
    "check_request_status",
    {
      title: "Check an approval request",
      description: "Check whether an execution request is still pending. Once approved or denied, the request account is closed.",
      inputSchema: { request: z.string().describe("Request address returned by create_execution_request") },
    },
    async ({ request }) => {
      const addr = new PublicKey(request);
      const info = await connection.getAccountInfo(addr);
      if (!info) return text({ request, status: "resolved", note: "The request was approved or denied. Use list_transactions to see if it executed." });
      const r = await client.fetchRequest(addr);
      const d = await decimals(r.mint);
      return text({
        request,
        status: Number(r.expiresAt) * 1000 < Date.now() ? "expired" : "pending",
        amount: fromBaseUnits(r.amount, d),
        purpose: r.purpose,
        expires_at: new Date(Number(r.expiresAt) * 1000).toISOString(),
      });
    },
  );

  server.registerTool(
    "list_transactions",
    {
      title: "List executed transactions",
      description: "List on-chain transaction records for the Execution Account (executed, blocked by breaker, approved by owner).",
      inputSchema: { ...accountArg, limit: z.number().int().min(1).max(50).optional() },
    },
    async ({ execution_account, limit }) => {
      const ea = pk(execution_account, cfg.defaultExecutionAccount, "execution_account");
      const recs = (await client.listRecords(ea)).slice(0, limit ?? 10);
      const out = await Promise.all(
        recs.map(async (r) => ({
          record: r.address,
          time: new Date(Number(r.timestamp) * 1000).toISOString(),
          agent: r.agent,
          amount: fromBaseUnits(r.amount, await decimals(r.mint)),
          recipient: r.recipientOwner,
          purpose: r.purpose,
          outcome: r.outcome,
        })),
      );
      return text(out);
    },
  );

  server.registerTool(
    "inspect_transaction",
    {
      title: "Inspect a transaction",
      description: "Inspect a RELAY transaction record address or a Solana transaction signature (status and decoded RELAY error).",
      inputSchema: { id: z.string().describe("TransactionRecord address or transaction signature") },
    },
    async ({ id }) => {
      if (id.length >= 80) {
        const tx = await connection.getTransaction(id, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
        if (!tx) return fail("Transaction not found (it may not have landed, or is too old for this RPC).");
        return text({
          signature: id,
          slot: tx.slot,
          success: !tx.meta?.err,
          error: tx.meta?.err ? decodeRelayError(tx.meta.err, tx.meta.logMessages) : null,
          explorer: explorerTx(id, cfg.cluster),
        });
      }
      const r = await client.fetchRecord(new PublicKey(id));
      return text({ ...r, amount_units: fromBaseUnits(r.amount, await decimals(r.mint)) });
    },
  );

  server.registerTool(
    "revoke_agent",
    {
      title: "Revoke my own authorization",
      description:
        "Permanently revoke THIS agent's authorization on an Execution Account (e.g. if you suspect your instructions were " +
        "manipulated). This cannot be undone by the agent. Only the owner can revoke other agents.",
      inputSchema: { ...accountArg, confirm: z.literal(true).describe("Must be true") },
    },
    async ({ execution_account }) => {
      const ea = pk(execution_account, cfg.defaultExecutionAccount, "execution_account");
      try {
        const res = await client.renounce(ea);
        return text({ revoked: true, signature: res.signature, explorer: res.explorerUrl });
      } catch (e) {
        return fail("Revocation failed", (e as { info?: unknown }).info ?? String(e));
      }
    },
  );

  return server;
}
