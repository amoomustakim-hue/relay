import { Command } from "commander";
import { PublicKey } from "@solana/web3.js";
import { currentWindow, PolicyInfo, WINDOW_SECONDS } from "@relay-protocol/sdk";
import { action, Ctx, getContext, getVault, ownerTx, printTx, resolveEa, resolveMint } from "../lib/context.js";
import { CliError } from "../lib/errors.js";
import { amountJson, formatAmount, formatTime, kv } from "../lib/output.js";
import { parseAmount, parsePubkey } from "../lib/parse.js";
import { policyJson } from "./account.js";

export async function fetchPolicyOrExplain(ctx: Ctx, ea: PublicKey, agent: PublicKey, mint: PublicKey): Promise<PolicyInfo> {
  try {
    return await ctx.client.fetchPolicy(ea, agent, mint);
  } catch (e) {
    if (/Account does not exist|has no data/i.test((e as Error).message))
      throw new CliError(
        `No policy for agent ${agent.toBase58()} and mint ${mint.toBase58()} on ${ea.toBase58()}.`,
        `Create one with \`relay policy set ${ea.toBase58()} ${agent.toBase58()} ${mint.toBase58()} --max-per-tx <n> --daily <n>\`.`,
      );
    throw e;
  }
}

interface LimitFlags {
  maxPerTx?: string;
  daily?: string;
  approval?: string;
}

function checkLimits(maxPerTx: bigint, daily: bigint, approval: bigint, decimals: number) {
  if (maxPerTx > daily)
    throw new CliError(`--max-per-tx (${formatAmount(maxPerTx, decimals)}) must not exceed --daily (${formatAmount(daily, decimals)}).`);
  if (approval > 0n && approval <= maxPerTx)
    throw new CliError(
      `--approval (${formatAmount(approval, decimals)}) must be greater than --max-per-tx (${formatAmount(maxPerTx, decimals)}) to be useful.`,
      "Requests are only for amounts above max-per-tx and up to the approval limit. Use --approval 0 to disable escalation.",
    );
}

export function register(program: Command): void {
  const policy = program
    .command("policy")
    .description("Per-agent, per-mint spending policies (limits enforced on-chain)")
    .addHelpText("after", "\nAmounts are decimal token units, converted with the vault mint's on-chain decimals.");

  policy
    .command("inspect")
    .description("Show limits, spend in the current 24h window and remaining allowance (read-only)")
    .argument("<ea>", "Execution Account address ('.' = config default)")
    .argument("<agentPk>", "agent public key")
    .argument("<mint>", "token mint ('.' = config default)")
    .action(
      action(async (eaArg: string, agentArg: string, mintArg: string, _opts: unknown, cmd: Command) => {
        const ctx = getContext(cmd);
        const ea = resolveEa(eaArg, ctx.settings);
        const agent = parsePubkey(agentArg, "agent public key");
        const mint = resolveMint(mintArg, ctx.settings);
        const p = await fetchPolicyOrExplain(ctx, ea, agent, mint);
        const now = BigInt(Math.floor(Date.now() / 1000));
        const w = currentWindow({ windowStart: p.windowStart, spentInWindow: p.spentInWindow }, now);
        const resetsAt = w.spentInWindow > 0n ? formatTime(w.windowStart + BigInt(WINDOW_SECONDS)) : "n/a (nothing spent in the current window)";
        const j = policyJson(p, now);
        const data = { executionAccount: ea, agent, ...j, spentInCurrentWindow: amountJson(w.spentInWindow, p.decimals), windowResetsAt: resetsAt };
        ctx.out.result(data, () =>
          [
            `Policy ${p.address.toBase58()}`,
            kv([
              ["Execution Account", ea.toBase58()],
              ["Agent", agent.toBase58()],
              ["Mint", `${mint.toBase58()} (${p.decimals} decimals)`],
              ["Max per tx", j.maxPerTx.ui],
              ["Daily limit", j.dailyLimit.ui],
              ["Approval limit", p.approvalLimit > 0n ? `${j.approvalLimit.ui} (agent may request up to this; owner approves)` : "off (no escalation)"],
              ["Spent (24h window)", formatAmount(w.spentInWindow, p.decimals)],
              ["Remaining now", `${j.remainingAllowance.ui} (largest single autonomous transfer)`],
              ["Window resets", resetsAt],
              ["Lifetime spent", j.lifetimeSpent.ui],
              ["Transactions", p.txCount],
            ], 2),
          ].join("\n"),
        );
      }),
    );

  const limitCmd = (name: "set" | "update", desc: string) => {
    const c = policy
      .command(name)
      .description(desc)
      .argument("<ea>", "Execution Account address ('.' = config default)")
      .argument("<agentPk>", "agent public key")
      .argument("<mint>", "token mint ('.' = config default)");
    if (name === "set") c.requiredOption("--max-per-tx <amount>", "largest single autonomous transfer").requiredOption("--daily <amount>", "max autonomous total per rolling 24h window");
    else c.option("--max-per-tx <amount>", "new max per transaction (default: keep current)").option("--daily <amount>", "new daily limit (default: keep current)");
    c.option("--approval <amount>", name === "set" ? "owner-approval ceiling for escalated requests (default 0 = off)" : "new approval ceiling (default: keep current; 0 = off)");
    c.action(
      action(async (eaArg: string, agentArg: string, mintArg: string, opts: LimitFlags, cmd: Command) => {
        const ctx = getContext(cmd, { signer: true });
        const ea = resolveEa(eaArg, ctx.settings);
        const agent = parsePubkey(agentArg, "agent public key");
        const mint = resolveMint(mintArg, ctx.settings);
        const vault = await getVault(ctx, ea, mint);
        const d = vault.decimals;
        let current: PolicyInfo | undefined;
        if (name === "update") {
          current = await fetchPolicyOrExplain(ctx, ea, agent, mint);
          if (!opts.maxPerTx && !opts.daily && opts.approval === undefined) throw new CliError("Nothing to update.", "Pass at least one of --max-per-tx, --daily, --approval.");
        }
        const maxPerTx = opts.maxPerTx ? parseAmount(opts.maxPerTx, d, { what: "--max-per-tx" }) : current!.maxPerTx;
        const dailyLimit = opts.daily ? parseAmount(opts.daily, d, { what: "--daily" }) : current!.dailyLimit;
        const approvalLimit = opts.approval !== undefined ? parseAmount(opts.approval, d, { what: "--approval", allowZero: true }) : (current?.approvalLimit ?? 0n);
        checkLimits(maxPerTx, dailyLimit, approvalLimit, d);
        const params = { executionAccount: ea, agent, mint, maxPerTx, dailyLimit, approvalLimit };
        const res = await ownerTx(ctx, () => (name === "set" ? ctx.client.configurePolicy(params) : ctx.client.updateSpendingLimit(params)));
        printTx(
          ctx,
          `${name === "set" ? "Configured" : "Updated"} policy for agent ${agent.toBase58()} on ${mint.toBase58()}`,
          res,
          { executionAccount: ea, agent, mint, maxPerTx: amountJson(maxPerTx, d), dailyLimit: amountJson(dailyLimit, d), approvalLimit: amountJson(approvalLimit, d) },
          [`  Limits:    ${formatAmount(maxPerTx, d)} per tx, ${formatAmount(dailyLimit, d)} per 24h, approval ${approvalLimit > 0n ? `up to ${formatAmount(approvalLimit, d)}` : "off"}`],
        );
      }),
    );
  };

  limitCmd("set", "Create the agent's policy for a mint (owner). Requires the mint's vault to exist");
  limitCmd("update", "Change an existing policy's limits (owner). Omitted flags keep their on-chain values");
}
