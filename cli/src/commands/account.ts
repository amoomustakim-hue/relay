import { Command } from "commander";
import { PublicKey } from "@solana/web3.js";
import {
  AgentInfo,
  ExecutionAccountInfo,
  explorerAddress,
  findExecutionAccount,
  findVault,
  PolicyInfo,
  remainingAllowance,
  RequestInfo,
  VaultInfo,
} from "@relay-protocol/sdk";
import { action, Ctx, getContext, getVault, ownerTx, printTx, resolveEa, resolveMint } from "../lib/context.js";
import { CliError } from "../lib/errors.js";
import { amountJson, formatAmount, formatTime, kv, short, table } from "../lib/output.js";
import { parseAmount, parsePositiveInt, parsePubkey } from "../lib/parse.js";

const nowSecs = () => BigInt(Math.floor(Date.now() / 1000));

export async function fetchAccountOrExplain(ctx: Ctx, ea: PublicKey): Promise<ExecutionAccountInfo> {
  try {
    return await ctx.client.fetchExecutionAccount(ea);
  } catch (e) {
    if (/Account does not exist|has no data/i.test((e as Error).message))
      throw new CliError(
        `No Execution Account at ${ea.toBase58()} on ${ctx.settings.cluster} (${ctx.settings.rpc}).`,
        "Check the address and --cluster/--rpc. List yours with `relay account list`.",
      );
    if (/discriminator/i.test((e as Error).message))
      throw new CliError(`${ea.toBase58()} is not a RELAY Execution Account.`);
    throw e;
  }
}

export function vaultJson(v: VaultInfo) {
  return {
    address: v.address,
    mint: v.mint,
    tokenAccount: v.tokenAccount,
    decimals: v.decimals,
    enabled: v.enabled,
    balance: amountJson(v.balance, v.decimals),
    totalDeposited: amountJson(v.totalDeposited, v.decimals),
    totalWithdrawn: amountJson(v.totalWithdrawn, v.decimals),
    totalExecuted: amountJson(v.totalExecuted, v.decimals),
    breaker: {
      enabled: v.breakerLimit > 0n,
      limit: amountJson(v.breakerLimit, v.decimals),
      spentInWindow: amountJson(v.breakerSpent, v.decimals),
      windowStart: formatTime(v.breakerWindowStart, "none"),
    },
  };
}

export function policyJson(p: PolicyInfo, now = nowSecs()) {
  const remaining = remainingAllowance({ maxPerTx: p.maxPerTx, dailyLimit: p.dailyLimit }, { windowStart: p.windowStart, spentInWindow: p.spentInWindow }, now);
  return {
    address: p.address,
    mint: p.mint,
    decimals: p.decimals,
    maxPerTx: amountJson(p.maxPerTx, p.decimals),
    dailyLimit: amountJson(p.dailyLimit, p.decimals),
    approvalLimit: amountJson(p.approvalLimit, p.decimals),
    escalationEnabled: p.approvalLimit > 0n,
    spentInWindow: amountJson(p.spentInWindow, p.decimals),
    windowStart: formatTime(p.windowStart, "none"),
    remainingAllowance: amountJson(remaining, p.decimals),
    lifetimeSpent: amountJson(p.lifetimeSpent, p.decimals),
    txCount: p.txCount,
  };
}

export function agentJson(a: AgentInfo, policies: PolicyInfo[], now = nowSecs()) {
  return {
    address: a.address,
    agent: a.agent,
    label: a.label,
    status: a.status,
    expiresAt: a.expiresAt === null ? null : formatTime(a.expiresAt),
    expired: a.expiresAt !== null && now >= a.expiresAt,
    allowedOps: a.allowedOps,
    approvedPrograms: a.approvedPrograms,
    approvedRecipients: a.approvedRecipients,
    nextNonce: a.nextNonce,
    lastExecutedAt: formatTime(a.lastExecutedAt),
    createdAt: formatTime(a.createdAt),
    policies: policies.filter((p) => p.agentAuthorization.equals(a.address)).map((p) => policyJson(p, now)),
  };
}

export function requestJson(r: RequestInfo, decimals: number | undefined, now = nowSecs()) {
  return {
    address: r.address,
    agent: r.agent,
    mint: r.mint,
    recipient: r.recipientOwner,
    destination: r.destination,
    amount: decimals === undefined ? { raw: r.amount.toString(), ui: null as string | null, decimals: null as number | null } : amountJson(r.amount, decimals),
    purpose: r.purpose,
    requestId: r.requestId,
    nonce: r.nonce,
    createdAt: formatTime(r.createdAt),
    expiresAt: formatTime(r.expiresAt),
    expired: now >= r.expiresAt,
  };
}

function fmtAmt(raw: bigint, decimals: number | undefined): string {
  return decimals === undefined ? `${raw} (base units)` : formatAmount(raw, decimals);
}

export function register(program: Command): void {
  const account = program
    .command("account")
    .description("Create, inspect and manage Execution Accounts (owner commands)")
    .addHelpText("after", "\nOwner commands sign with --keypair. `list` and `inspect` are read-only.");

  account
    .command("create")
    .description("Create a new Execution Account owned by the --keypair signer")
    .option("--id <n>", "account id (lets one owner have several accounts)", "0")
    .option("--guardian <pubkey>", "optional guardian who may suspend the account and revoke agents")
    .action(
      action(async (opts: { id: string; guardian?: string }, cmd: Command) => {
        const id = BigInt(parsePositiveInt(opts.id, "--id"));
        const guardian = opts.guardian ? parsePubkey(opts.guardian, "--guardian") : null;
        const ctx = getContext(cmd, { signer: true });
        const ea = findExecutionAccount(ctx.me, id, ctx.client.programId);
        if (await ctx.connection.getAccountInfo(ea))
          throw new CliError(`Execution Account ${ea.toBase58()} (id ${id}) already exists for ${ctx.me.toBase58()}.`, "Pick another --id.");
        const res = await ownerTx(ctx, () => ctx.client.createExecutionAccount({ accountId: id, guardian }));
        printTx(ctx, `Created Execution Account ${res.executionAccount.toBase58()}`, res, { executionAccount: res.executionAccount, accountId: id, owner: ctx.me, guardian }, [
          `  Owner:     ${ctx.me.toBase58()}`,
          `  Guardian:  ${guardian?.toBase58() ?? "none"}`,
          `  Next:      relay account register-asset ${res.executionAccount.toBase58()} <mint>`,
        ]);
      }),
    );

  account
    .command("list")
    .description("List Execution Accounts owned by an address (default: the --keypair public key)")
    .option("--owner <pubkey>", "owner to look up (read-only; no keypair needed)")
    .action(
      action(async (opts: { owner?: string }, cmd: Command) => {
        const owner = opts.owner ? parsePubkey(opts.owner, "--owner") : undefined;
        const ctx = owner ? getContext(cmd) : getContext(cmd, { signer: true });
        const who = owner ?? ctx.me;
        const accounts = (await ctx.client.listExecutionAccounts(who)).sort((a, b) => Number(a.accountId - b.accountId));
        ctx.out.result({ owner: who, count: accounts.length, accounts }, () =>
          [
            `Execution Accounts owned by ${who.toBase58()} on ${ctx.settings.cluster}:`,
            table(
              ["ADDRESS", "ID", "STATUS", "AGENTS", "GUARDIAN", "CREATED"],
              accounts.map((a) => [a.address.toBase58(), a.accountId.toString(), a.status, String(a.agentCount), a.guardian ? short(a.guardian) : "-", formatTime(a.createdAt)]),
            ),
          ].join("\n"),
        );
      }),
    );

  account
    .command("inspect")
    .description("Show status, owner, guardian, vaults and balances, agents and pending requests (read-only)")
    .argument("[ea]", "Execution Account address (default: relay.config.json executionAccount)")
    .action(
      action(async (eaArg: string | undefined, _opts: unknown, cmd: Command) => {
        const ctx = getContext(cmd);
        const ea = resolveEa(eaArg, ctx.settings);
        const info = await fetchAccountOrExplain(ctx, ea);
        const [vaults, agents, policies, requests] = await Promise.all([
          ctx.client.listVaults(ea),
          ctx.client.listAgents(ea),
          ctx.client.listPolicies(ea),
          ctx.client.listRequests(ea),
        ]);
        const now = nowSecs();
        const decimals = new Map(vaults.map((v) => [v.mint.toBase58(), v.decimals]));
        const data = {
          address: info.address,
          cluster: ctx.settings.cluster,
          explorerUrl: explorerAddress(info.address, ctx.settings.cluster),
          status: info.status,
          owner: info.owner,
          pendingOwner: info.pendingOwner,
          guardian: info.guardian,
          creator: info.creator,
          accountId: info.accountId,
          agentCount: info.agentCount,
          createdAt: formatTime(info.createdAt),
          updatedAt: formatTime(info.updatedAt),
          vaults: vaults.map(vaultJson),
          agents: agents.map((a) => agentJson(a, policies, now)),
          pendingRequests: requests.map((r) => requestJson(r, decimals.get(r.mint.toBase58()), now)),
        };
        ctx.out.result(data, () => {
          const lines = [
            `Execution Account ${info.address.toBase58()}`,
            kv([
              ["Status", info.status.toUpperCase()],
              ["Owner", info.owner.toBase58()],
              ["Pending owner", info.pendingOwner?.toBase58() ?? "none"],
              ["Guardian", info.guardian?.toBase58() ?? "none"],
              ["Account id", info.accountId],
              ["Created", formatTime(info.createdAt)],
              ["Updated", formatTime(info.updatedAt)],
              ["Explorer", data.explorerUrl],
            ], 2),
            "",
            `Vaults (${vaults.length}):`,
            table(
              ["MINT", "BALANCE", "DEPOSITED", "WITHDRAWN", "EXECUTED", "BREAKER", "ENABLED"],
              vaults.map((v) => [
                v.mint.toBase58(),
                formatAmount(v.balance, v.decimals),
                formatAmount(v.totalDeposited, v.decimals),
                formatAmount(v.totalWithdrawn, v.decimals),
                formatAmount(v.totalExecuted, v.decimals),
                v.breakerLimit > 0n ? `${formatAmount(v.breakerSpent, v.decimals)}/${formatAmount(v.breakerLimit, v.decimals)}` : "off",
                v.enabled ? "yes" : "no",
              ]),
              2,
            ),
            "",
            `Agents (${agents.length}):`,
            table(
              ["AGENT", "LABEL", "STATUS", "EXPIRES", "RECIPIENTS", "POLICIES", "NEXT NONCE"],
              data.agents.map((a, i) => [
                agents[i].agent.toBase58(),
                a.label,
                a.expired && a.status === "active" ? "expired" : a.status,
                a.expiresAt ?? "never",
                String(agents[i].approvedRecipients.length),
                String(a.policies.length),
                a.nextNonce.toString(),
              ]),
              2,
            ),
            "",
            `Pending requests (${requests.length}):`,
            table(
              ["REQUEST", "AGENT", "AMOUNT", "TO", "EXPIRES", "PURPOSE"],
              requests.map((r) => [
                r.address.toBase58(),
                short(r.agent),
                fmtAmt(r.amount, decimals.get(r.mint.toBase58())),
                short(r.recipientOwner),
                (now >= r.expiresAt ? "EXPIRED " : "") + formatTime(r.expiresAt),
                r.purpose,
              ]),
              2,
            ),
          ];
          return lines.join("\n");
        });
      }),
    );

  account
    .command("deposit")
    .description("Deposit tokens from the signer's associated token account into the vault (anyone may deposit)")
    .argument("<ea>", "Execution Account address ('.' = config default)")
    .argument("<mint>", "token mint ('.' = config default)")
    .argument("<amount>", "amount in decimal token units, e.g. 12.5")
    .action(
      action(async (eaArg: string, mintArg: string, amountArg: string, _opts: unknown, cmd: Command) => {
        const ctx = getContext(cmd, { signer: true });
        const ea = resolveEa(eaArg, ctx.settings);
        const mint = resolveMint(mintArg, ctx.settings);
        const vault = await getVault(ctx, ea, mint);
        const amount = parseAmount(amountArg, vault.decimals);
        const res = await ownerTx(ctx, () => ctx.client.deposit(ea, mint, amount));
        printTx(ctx, `Deposited ${formatAmount(amount, vault.decimals)} into vault ${vault.address.toBase58()}`, res, {
          executionAccount: ea,
          mint,
          amount: amountJson(amount, vault.decimals),
          newBalance: amountJson(vault.balance + amount, vault.decimals),
        }, [`  New balance: ${formatAmount(vault.balance + amount, vault.decimals)}`]);
      }),
    );

  account
    .command("withdraw")
    .description("Owner withdraws tokens from the vault (default destination: owner's associated token account)")
    .argument("<ea>", "Execution Account address ('.' = config default)")
    .argument("<mint>", "token mint ('.' = config default)")
    .argument("<amount>", "amount in decimal token units")
    .option("--to <tokenAccount>", "destination token account (must be for the same mint)")
    .action(
      action(async (eaArg: string, mintArg: string, amountArg: string, opts: { to?: string }, cmd: Command) => {
        const ctx = getContext(cmd, { signer: true });
        const ea = resolveEa(eaArg, ctx.settings);
        const mint = resolveMint(mintArg, ctx.settings);
        const to = opts.to ? parsePubkey(opts.to, "--to token account") : undefined;
        const vault = await getVault(ctx, ea, mint);
        const amount = parseAmount(amountArg, vault.decimals);
        if (amount > vault.balance)
          throw new CliError(`Vault holds only ${formatAmount(vault.balance, vault.decimals)}; cannot withdraw ${formatAmount(amount, vault.decimals)}.`);
        const res = await ownerTx(ctx, () => ctx.client.withdraw(ea, mint, amount, to));
        printTx(ctx, `Withdrew ${formatAmount(amount, vault.decimals)} from vault ${vault.address.toBase58()}`, res, {
          executionAccount: ea,
          mint,
          amount: amountJson(amount, vault.decimals),
          destination: to ?? "owner associated token account",
        });
      }),
    );

  account
    .command("register-asset")
    .description("Enable a token mint on the Execution Account (creates its vault)")
    .argument("<ea>", "Execution Account address ('.' = config default)")
    .argument("<mint>", "SPL Token mint ('.' = config default)")
    .action(
      action(async (eaArg: string, mintArg: string, _opts: unknown, cmd: Command) => {
        const ctx = getContext(cmd, { signer: true });
        const ea = resolveEa(eaArg, ctx.settings);
        const mint = resolveMint(mintArg, ctx.settings);
        const vault = findVault(ea, mint, ctx.client.programId);
        if (await ctx.connection.getAccountInfo(vault)) throw new CliError(`Mint ${mint.toBase58()} is already registered (vault ${vault.toBase58()}).`);
        const res = await ownerTx(ctx, () => ctx.client.registerAsset(ea, mint));
        printTx(ctx, `Registered mint ${mint.toBase58()}: vault ${vault.toBase58()}`, res, { executionAccount: ea, mint, vault });
      }),
    );

  account
    .command("suspend")
    .description("Freeze the Execution Account: all agent execution stops (owner or guardian)")
    .argument("<ea>", "Execution Account address ('.' = config default)")
    .action(
      action(async (eaArg: string, _opts: unknown, cmd: Command) => {
        const ctx = getContext(cmd, { signer: true });
        const ea = resolveEa(eaArg, ctx.settings);
        const res = await ownerTx(ctx, () => ctx.client.suspend(ea));
        printTx(ctx, `Suspended ${ea.toBase58()}. Agents can no longer execute.`, res, { executionAccount: ea, status: "suspended" });
      }),
    );

  account
    .command("reactivate")
    .description("Reactivate a suspended Execution Account (owner only)")
    .argument("<ea>", "Execution Account address ('.' = config default)")
    .action(
      action(async (eaArg: string, _opts: unknown, cmd: Command) => {
        const ctx = getContext(cmd, { signer: true });
        const ea = resolveEa(eaArg, ctx.settings);
        const res = await ownerTx(ctx, () => ctx.client.reactivate(ea));
        printTx(ctx, `Reactivated ${ea.toBase58()}.`, res, { executionAccount: ea, status: "active" });
      }),
    );

  account
    .command("breaker")
    .description("Set the vault's circuit breaker: max total agent spend per 24h before the account auto-suspends (0 disables)")
    .argument("<ea>", "Execution Account address ('.' = config default)")
    .argument("<mint>", "token mint ('.' = config default)")
    .argument("<limit>", "limit in decimal token units; 0 disables the breaker")
    .action(
      action(async (eaArg: string, mintArg: string, limitArg: string, _opts: unknown, cmd: Command) => {
        const ctx = getContext(cmd, { signer: true });
        const ea = resolveEa(eaArg, ctx.settings);
        const mint = resolveMint(mintArg, ctx.settings);
        const vault = await getVault(ctx, ea, mint);
        const limit = parseAmount(limitArg, vault.decimals, { what: "limit", allowZero: true });
        const res = await ownerTx(ctx, () => ctx.client.configureCircuitBreaker(ea, mint, limit));
        printTx(
          ctx,
          limit === 0n ? `Circuit breaker DISABLED for ${mint.toBase58()}` : `Circuit breaker set to ${formatAmount(limit, vault.decimals)} per 24h for ${mint.toBase58()}`,
          res,
          { executionAccount: ea, mint, limit: amountJson(limit, vault.decimals), enabled: limit > 0n },
        );
      }),
    );
}
