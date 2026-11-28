import { Command } from "commander";
import { PublicKey } from "@solana/web3.js";
import { AgentInfo, findAgentAuthorization } from "@relay-protocol/sdk";
import { action, Ctx, getContext, ownerTx, printTx, resolveEa } from "../lib/context.js";
import { CliError } from "../lib/errors.js";
import { formatAmount, kv, table } from "../lib/output.js";
import { parseExpiry, parsePubkey } from "../lib/parse.js";
import { agentJson, fetchAccountOrExplain } from "./account.js";

export const SPL_TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";

export async function fetchAgentOrExplain(ctx: Ctx, ea: PublicKey, agent: PublicKey): Promise<AgentInfo> {
  try {
    return await ctx.client.fetchAgent(ea, agent);
  } catch (e) {
    if (/Account does not exist|has no data/i.test((e as Error).message))
      throw new CliError(
        `Agent ${agent.toBase58()} is not authorized on Execution Account ${ea.toBase58()} (${ctx.settings.cluster}).`,
        `Authorize it with \`relay agent authorize ${ea.toBase58()} ${agent.toBase58()}\`.`,
      );
    throw e;
  }
}

export function register(program: Command): void {
  const agent = program
    .command("agent")
    .description("Authorize and configure agents on an Execution Account")
    .addHelpText("after", "\nOwner commands sign with --keypair; `renounce` is signed by the agent itself. `list` and `inspect` are read-only.");

  agent
    .command("authorize")
    .description("Authorize an agent key to execute transfers (it still needs recipients, the SPL Token program and a policy)")
    .argument("<ea>", "Execution Account address ('.' = config default)")
    .argument("<agentPk>", "agent public key")
    .option("--label <text>", "human-readable label (max 32 bytes)", "agent")
    .option("--expires <iso|unix>", "expiry as unix seconds or ISO date (default: never)")
    .action(
      action(async (eaArg: string, agentArg: string, opts: { label: string; expires?: string }, cmd: Command) => {
        const agentPk = parsePubkey(agentArg, "agent public key");
        if (new TextEncoder().encode(opts.label).length > 32) throw new CliError("--label must be at most 32 bytes.");
        const expiresAt = opts.expires ? parseExpiry(opts.expires) : null;
        const ctx = getContext(cmd, { signer: true });
        const ea = resolveEa(eaArg, ctx.settings);
        if (await ctx.connection.getAccountInfo(findAgentAuthorization(ea, agentPk, ctx.client.programId)))
          throw new CliError(`Agent ${agentPk.toBase58()} already has an authorization on ${ea.toBase58()}.`, "See `relay agent inspect`. A revoked agent key cannot be re-authorized; use a new key.");
        const res = await ownerTx(ctx, () => ctx.client.authorizeAgent({ executionAccount: ea, agent: agentPk, label: opts.label, expiresAt }));
        printTx(ctx, `Authorized agent ${agentPk.toBase58()} (${opts.label})`, res, {
          executionAccount: ea,
          agent: agentPk,
          agentAuthorization: res.agentAuthorization,
          label: opts.label,
          expiresAt: expiresAt === null ? null : new Date(Number(expiresAt) * 1000).toISOString(),
        }, [
          `  Expires:   ${expiresAt === null ? "never" : new Date(Number(expiresAt) * 1000).toISOString()}`,
          `  Next:      relay agent allow-recipient ${ea.toBase58()} ${agentPk.toBase58()} <wallet>`,
          `             relay agent allow-program ${ea.toBase58()} ${agentPk.toBase58()}`,
          `             relay policy set ${ea.toBase58()} ${agentPk.toBase58()} <mint> --max-per-tx <n> --daily <n>`,
        ]);
      }),
    );

  agent
    .command("list")
    .description("List agents on an Execution Account with their status and policies (read-only)")
    .argument("[ea]", "Execution Account address (default: relay.config.json executionAccount)")
    .action(
      action(async (eaArg: string | undefined, _opts: unknown, cmd: Command) => {
        const ctx = getContext(cmd);
        const ea = resolveEa(eaArg, ctx.settings);
        await fetchAccountOrExplain(ctx, ea);
        const [agents, policies] = await Promise.all([ctx.client.listAgents(ea), ctx.client.listPolicies(ea)]);
        const data = agents.map((a) => agentJson(a, policies));
        ctx.out.result({ executionAccount: ea, count: data.length, agents: data }, () =>
          [
            `Agents on ${ea.toBase58()}:`,
            table(
              ["AGENT", "LABEL", "STATUS", "EXPIRES", "RECIPIENTS", "PROGRAMS", "POLICIES", "LAST EXECUTED"],
              data.map((a, i) => [
                agents[i].agent.toBase58(),
                a.label,
                a.expired && a.status === "active" ? "expired" : a.status,
                a.expiresAt ?? "never",
                String(agents[i].approvedRecipients.length),
                String(agents[i].approvedPrograms.length),
                String(a.policies.length),
                a.lastExecutedAt,
              ]),
            ),
          ].join("\n"),
        );
      }),
    );

  agent
    .command("inspect")
    .description("Show one agent's authorization: status, expiry, allowlists and per-mint policies (read-only)")
    .argument("<ea>", "Execution Account address ('.' = config default)")
    .argument("<agentPk>", "agent public key")
    .action(
      action(async (eaArg: string, agentArg: string, _opts: unknown, cmd: Command) => {
        const ctx = getContext(cmd);
        const ea = resolveEa(eaArg, ctx.settings);
        const agentPk = parsePubkey(agentArg, "agent public key");
        const info = await fetchAgentOrExplain(ctx, ea, agentPk);
        const policies = (await ctx.client.listPolicies(ea)).filter((p) => p.agentAuthorization.equals(info.address));
        const data = { executionAccount: ea, ...agentJson(info, policies) };
        ctx.out.result(data, () =>
          [
            `Agent ${info.agent.toBase58()} on ${ea.toBase58()}`,
            kv([
              ["Authorization", info.address.toBase58()],
              ["Label", info.label],
              ["Status", data.expired && info.status === "active" ? "EXPIRED" : info.status.toUpperCase()],
              ["Expires", data.expiresAt ?? "never"],
              ["Allowed ops", `0x${info.allowedOps.toString(16)}${info.allowedOps & 1 ? " (transfer)" : ""}`],
              ["Next nonce", info.nextNonce],
              ["Last executed", data.lastExecutedAt],
              ["Created", data.createdAt],
            ], 2),
            `  Approved programs (${info.approvedPrograms.length}):`,
            ...(info.approvedPrograms.length ? info.approvedPrograms.map((p) => `    ${p.toBase58()}${p.toBase58() === SPL_TOKEN_PROGRAM ? " (SPL Token)" : ""}`) : ["    (none) -> relay agent allow-program"]),
            `  Approved recipients (${info.approvedRecipients.length}):`,
            ...(info.approvedRecipients.length ? info.approvedRecipients.map((r) => `    ${r.toBase58()}`) : ["    (none) -> relay agent allow-recipient"]),
            `  Policies (${policies.length}):`,
            policies.length
              ? table(
                  ["MINT", "MAX/TX", "DAILY", "APPROVAL", "SPENT (24h)", "REMAINING"],
                  data.policies.map((p, i) => [
                    p.mint.toBase58(),
                    p.maxPerTx.ui,
                    p.dailyLimit.ui,
                    policies[i].approvalLimit > 0n ? p.approvalLimit.ui : "off",
                    formatAmount(policies[i].spentInWindow, p.decimals),
                    p.remainingAllowance.ui,
                  ]),
                  4,
                )
              : "    (none) -> relay policy set",
          ].join("\n"),
        );
      }),
    );

  const allowlist = (name: string, desc: string, fn: (ctx: Ctx, ea: PublicKey, agent: PublicKey, wallet: PublicKey) => Promise<unknown>, verb: string) =>
    agent
      .command(name)
      .description(desc)
      .argument("<ea>", "Execution Account address ('.' = config default)")
      .argument("<agentPk>", "agent public key")
      .argument("<wallet>", "recipient wallet (owner of the destination token account)")
      .action(
        action(async (eaArg: string, agentArg: string, walletArg: string, _opts: unknown, cmd: Command) => {
          const agentPk = parsePubkey(agentArg, "agent public key");
          const wallet = parsePubkey(walletArg, "recipient wallet");
          const ctx = getContext(cmd, { signer: true });
          const ea = resolveEa(eaArg, ctx.settings);
          const res = (await ownerTx(ctx, () => fn(ctx, ea, agentPk, wallet))) as Parameters<typeof printTx>[2];
          printTx(ctx, `${verb} recipient ${wallet.toBase58()} for agent ${agentPk.toBase58()}`, res, { executionAccount: ea, agent: agentPk, recipient: wallet });
        }),
      );

  allowlist("allow-recipient", "Add a recipient wallet to the agent's allowlist (owner)", (c, ea, a, w) => c.client.addApprovedRecipient(ea, a, w), "Approved");
  allowlist("remove-recipient", "Remove a recipient wallet from the agent's allowlist (owner)", (c, ea, a, w) => c.client.removeApprovedRecipient(ea, a, w), "Removed");

  const programCmd = (name: string, desc: string, add: boolean) =>
    agent
      .command(name)
      .description(desc)
      .argument("<ea>", "Execution Account address ('.' = config default)")
      .argument("<agentPk>", "agent public key")
      .argument("[program]", "target program id (v1 supports only SPL Token)", SPL_TOKEN_PROGRAM)
      .action(
        action(async (eaArg: string, agentArg: string, programArg: string, _opts: unknown, cmd: Command) => {
          const agentPk = parsePubkey(agentArg, "agent public key");
          const prog = parsePubkey(programArg, "program id");
          if (add && prog.toBase58() !== SPL_TOKEN_PROGRAM)
            throw new CliError(`RELAY v1 only supports the SPL Token program as a target (got ${prog.toBase58()}).`, "Omit [program] to approve SPL Token. See `relay adapter list`.");
          const ctx = getContext(cmd, { signer: true });
          const ea = resolveEa(eaArg, ctx.settings);
          const res = await ownerTx(ctx, () => (add ? ctx.client.addApprovedProgram(ea, agentPk, prog) : ctx.client.removeApprovedProgram(ea, agentPk, prog)));
          printTx(ctx, `${add ? "Approved" : "Removed"} program ${prog.toBase58()} for agent ${agentPk.toBase58()}`, res, { executionAccount: ea, agent: agentPk, program: prog });
        }),
      );

  programCmd("allow-program", "Approve a target program for the agent (default and only v1 option: SPL Token)", true);
  programCmd("remove-program", "Remove an approved target program from the agent", false);

  agent
    .command("revoke")
    .description("Revoke an agent permanently (owner or guardian)")
    .argument("<ea>", "Execution Account address ('.' = config default)")
    .argument("<agentPk>", "agent public key")
    .action(
      action(async (eaArg: string, agentArg: string, _opts: unknown, cmd: Command) => {
        const agentPk = parsePubkey(agentArg, "agent public key");
        const ctx = getContext(cmd, { signer: true });
        const ea = resolveEa(eaArg, ctx.settings);
        const res = await ownerTx(ctx, () => ctx.client.revokeAgent(ea, agentPk));
        printTx(ctx, `Revoked agent ${agentPk.toBase58()}`, res, { executionAccount: ea, agent: agentPk, status: "revoked" });
      }),
    );

  agent
    .command("renounce")
    .description("The agent revokes its OWN authorization (signer = --keypair is the agent), e.g. after a suspected compromise")
    .argument("<ea>", "Execution Account address ('.' = config default)")
    .action(
      action(async (eaArg: string, _opts: unknown, cmd: Command) => {
        const ctx = getContext(cmd, { signer: true });
        const ea = resolveEa(eaArg, ctx.settings);
        await fetchAgentOrExplain(ctx, ea, ctx.me);
        const res = await ownerTx(ctx, () => ctx.client.renounce(ea));
        printTx(ctx, `Agent ${ctx.me.toBase58()} renounced its authorization on ${ea.toBase58()}`, res, { executionAccount: ea, agent: ctx.me, status: "revoked" });
      }),
    );
}
