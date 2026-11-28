import { Command } from "commander";
import { PublicKey } from "@solana/web3.js";
import { explorerTx, findAgentAuthorization, findPolicy, findVault, MAX_REQUEST_TTL, MIN_REQUEST_TTL, PreflightResult } from "@relay-protocol/sdk";
import { action, Ctx, getContext, getVault, loadKeypair, printTx, resolveEa, resolveMint, txFailure } from "../lib/context.js";
import { CliError, ERROR_HINTS } from "../lib/errors.js";
import { amountJson, formatAmount, kv } from "../lib/output.js";
import { parseAmount, parsePositiveInt, parsePubkey } from "../lib/parse.js";
import { fetchAccountOrExplain } from "./account.js";

/** Plain-English explanation of a preflight reason. */
export const DECISION_TEXT: Record<string, string> = {
  AccountSuspended: "the Execution Account is suspended (by the owner, the guardian or a tripped circuit breaker)",
  AgentRevoked: "this agent's authorization has been revoked",
  AgentExpired: "this agent's authorization has expired",
  OperationNotPermitted: "the agent is not allowed to perform transfers",
  ProgramNotApproved: "the SPL Token program is not on the agent's approved-program list",
  RecipientNotApproved: "the recipient wallet is not on the agent's approved-recipient list",
  ZeroAmount: "the amount is zero",
  ExceedsPerTransactionLimit: "the amount is above the policy's max-per-tx",
  ExceedsDailyLimit: "the amount would exceed what is left of the agent's 24h allowance",
  InvalidLimits: "the policy's limits are invalid",
  InsufficientVaultBalance: "the vault does not hold enough tokens",
};

/** Explain which RELAY account is missing, for agents that are not fully set up. */
async function diagnoseMissing(ctx: Ctx, ea: PublicKey, agent: PublicKey, mint: PublicKey): Promise<CliError | null> {
  const auth = findAgentAuthorization(ea, agent, ctx.client.programId);
  const [vault, authInfo, policy] = await ctx.connection.getMultipleAccountsInfo([
    findVault(ea, mint, ctx.client.programId),
    auth,
    findPolicy(auth, mint, ctx.client.programId),
  ]);
  const e = ea.toBase58(), a = agent.toBase58(), m = mint.toBase58();
  if (!vault) return new CliError(`Mint ${m} is not registered on ${e}.`, `Owner: relay account register-asset ${e} ${m}`);
  if (!authInfo) return new CliError(`Agent ${a} is not authorized on ${e}.`, `Owner: relay agent authorize ${e} ${a}`);
  if (!policy) return new CliError(`Agent ${a} has no policy for mint ${m}.`, `Owner: relay policy set ${e} ${a} ${m} --max-per-tx <n> --daily <n>`);
  return null;
}

function agentIdentity(cmd: Command, agentOpt?: string): { agent: PublicKey; viaKeypair: boolean } {
  if (agentOpt) return { agent: parsePubkey(agentOpt, "--agent"), viaKeypair: false };
  const ctx = getContext(cmd); // settings only
  return { agent: loadKeypair(ctx.settings.keypairPath).publicKey, viaKeypair: true };
}

export function register(program: Command): void {
  program
    .command("execute")
    .description("Agent transfers tokens from the vault to an approved recipient (signer = --keypair is the AGENT)")
    .argument("<ea>", "Execution Account address ('.' = config default)")
    .argument("<mint>", "token mint ('.' = config default)")
    .argument("<recipient>", "recipient wallet (its associated token account is created if needed)")
    .argument("<amount>", "amount in decimal token units")
    .requiredOption("--purpose <text>", "payment purpose recorded on-chain (max 64 bytes)")
    .option("--skip-preflight", "skip RPC simulation so a rejected transfer still LANDS on-chain (visible in explorers; costs a fee)")
    .option("--request", "create an escalation request for the owner to approve instead of executing")
    .option("--ttl <seconds>", "with --request: seconds until the request expires (60..604800)", "86400")
    .addHelpText(
      "after",
      `
Outcomes and exit codes:
  executed            tokens moved                                         exit 0
  blocked_by_breaker  circuit breaker tripped: no tokens moved, account    exit 3
                      is now suspended (the attempt is recorded on-chain)
  rejected            the program refused it (error name shown; landed     exit 1
                      on-chain or rejected in simulation)
  --request           request created; owner runs \`relay request approve\` exit 0`,
    )
    .action(
      action(async (eaArg: string, mintArg: string, recipientArg: string, amountArg: string, opts: { purpose: string; skipPreflight?: boolean; request?: boolean; ttl: string }, cmd: Command) => {
        const recipient = parsePubkey(recipientArg, "recipient wallet");
        const purpose = opts.purpose.trim();
        if (!purpose) throw new CliError("--purpose must not be empty.");
        if (new TextEncoder().encode(purpose).length > 64) throw new CliError("--purpose must be at most 64 bytes (UTF-8).");
        const ttl = parsePositiveInt(opts.ttl, "--ttl", MIN_REQUEST_TTL, MAX_REQUEST_TTL);
        const ctx = getContext(cmd, { signer: true });
        const ea = resolveEa(eaArg, ctx.settings);
        const mint = resolveMint(mintArg, ctx.settings);
        const vault = await getVault(ctx, ea, mint);
        const amount = parseAmount(amountArg, vault.decimals);
        const missing = await diagnoseMissing(ctx, ea, ctx.me, mint);
        if (missing) throw missing;
        const base = { executionAccount: ea, agent: ctx.me, mint, recipient, amount: amountJson(amount, vault.decimals), purpose };
        const amt = formatAmount(amount, vault.decimals);

        if (opts.request) {
          const res = await ctx.client.requestTransfer({ executionAccount: ea, mint, recipient, amount, purpose, ttlSeconds: ttl, skipPreflight: opts.skipPreflight });
          if (!res.ok) throw txFailure(ctx, res);
          printTx(ctx, `REQUEST CREATED: ${amt} to ${recipient.toBase58()} awaits owner approval`, res, {
            ...base,
            outcome: "request_created",
            request: res.request,
            requestId: res.requestId,
            nonce: res.nonce,
            expiresInSeconds: ttl,
          }, [`  Request:   ${res.request?.toBase58()}`, `  Owner:     relay request approve ${res.request?.toBase58()}`]);
          return;
        }

        const res = await ctx.client.executeTransfer({ executionAccount: ea, mint, recipient, amount, purpose, skipPreflight: opts.skipPreflight });
        const explorerUrl = res.signature ? (res.explorerUrl ?? explorerTx(res.signature, ctx.settings.cluster)) : undefined;
        if (!res.ok) {
          const f = txFailure(ctx, res);
          if (ctx.out.json) {
            ctx.out.result({ ok: false, ...base, outcome: "rejected", error: { name: f.report.name, code: f.report.code, message: f.report.message, hint: f.report.hint }, landed: res.landed, signature: res.signature, explorerUrl, requestId: res.requestId }, "");
          } else {
            const lines = [
              `REJECTED: ${f.report.name}${f.report.code !== undefined ? ` (${f.report.code})` : ""}: ${f.report.message}`,
              res.landed ? "  Landed on-chain and failed inside the RELAY program (fee charged)." : "  Rejected during simulation: the transaction never reached the chain.",
              ...(res.signature ? [`  Signature: ${res.signature}`, `  Explorer:  ${explorerUrl}`] : []),
              ...(ERROR_HINTS[f.report.name] ? [`  Hint: ${ERROR_HINTS[f.report.name]}`] : []),
              ...(!res.landed ? ["  (Use --skip-preflight to make the rejection land on-chain as proof.)"] : []),
            ];
            process.stderr.write(lines.join("\n") + "\n");
          }
          process.exitCode = 1;
          return;
        }
        const blocked = res.outcome === "blocked_by_breaker";
        printTx(
          ctx,
          blocked
            ? `BLOCKED BY CIRCUIT BREAKER: ${amt} was NOT sent. The Execution Account is now suspended; the owner must review, reset the breaker and reactivate.`
            : `EXECUTED: sent ${amt} to ${recipient.toBase58()}`,
          res,
          { ...base, outcome: res.outcome, landed: res.landed, record: res.record, requestId: res.requestId, nonce: res.nonce },
          [`  Record:    ${res.record?.toBase58()}`, `  Purpose:   ${purpose}`],
        );
        if (blocked) process.exitCode = 3;
      }),
    );

  program
    .command("simulate")
    .description("ADVISORY preflight: would the program accept this agent transfer? (read-only, sends nothing)")
    .argument("<ea>", "Execution Account address ('.' = config default)")
    .argument("<mint>", "token mint ('.' = config default)")
    .argument("<recipient>", "recipient wallet")
    .argument("<amount>", "amount in decimal token units")
    .option("--agent <pubkey>", "agent public key to simulate as (default: the --keypair public key)")
    .addHelpText("after", "\nThe on-chain RELAY program is the only authority; this check mirrors its rules from current chain state.\nExit code 0 if it would be accepted, 2 if it would be rejected.")
    .action(
      action(async (eaArg: string, mintArg: string, recipientArg: string, amountArg: string, opts: { agent?: string }, cmd: Command) => {
        const recipient = parsePubkey(recipientArg, "recipient wallet");
        const { agent } = agentIdentity(cmd, opts.agent);
        const ctx = getContext(cmd, { readAs: agent });
        const ea = resolveEa(eaArg, ctx.settings);
        const mint = resolveMint(mintArg, ctx.settings);
        await fetchAccountOrExplain(ctx, ea);
        const vault = await getVault(ctx, ea, mint);
        const amount = parseAmount(amountArg, vault.decimals);
        const missing = await diagnoseMissing(ctx, ea, agent, mint);
        if (missing) throw missing;
        const pre: PreflightResult = await ctx.client.preflightTransfer({ executionAccount: ea, mint, recipient, amount });
        const d = vault.decimals;
        const amt = formatAmount(amount, d);
        const decision = pre.ok ? (pre.wouldTripBreaker ? "would_trip_breaker" : "would_execute") : pre.canEscalate && (pre.reason === "ExceedsPerTransactionLimit" || pre.reason === "ExceedsDailyLimit") ? "would_reject_can_request" : "would_reject";
        const explanation = pre.ok
          ? pre.wouldTripBreaker
            ? `All agent checks pass, but ${amt} would exceed the vault's circuit breaker: the transfer would be BLOCKED (no tokens move) and the account suspended.`
            : `All checks pass: ${amt} is within the policy and the vault balance.`
          : `Would be rejected with ${pre.reason}: ${DECISION_TEXT[pre.reason ?? ""] ?? pre.reason}.` +
            (decision === "would_reject_can_request" ? ` The amount is within the approval limit, so the agent can escalate: relay execute ... --request` : "");
        const advisory = "Advisory only: the on-chain RELAY program is the authority and re-checks everything when the transaction executes.";
        ctx.out.result(
          {
            ok: pre.ok,
            decision,
            reason: pre.reason ?? null,
            explanation,
            agent,
            executionAccount: ea,
            mint,
            recipient,
            amount: amountJson(amount, d),
            remainingAllowance: amountJson(pre.remainingAllowance, d),
            wouldTripBreaker: pre.wouldTripBreaker,
            canEscalate: pre.canEscalate,
            vaultBalance: amountJson(vault.balance, d),
            advisory,
          },
          () =>
            [
              `${pre.ok ? (pre.wouldTripBreaker ? "WOULD TRIP BREAKER" : "WOULD EXECUTE") : "WOULD BE REJECTED"}: ${amt} from ${ea.toBase58()} to ${recipient.toBase58()}`,
              `  ${explanation}`,
              kv([
                ["Agent", agent.toBase58()],
                ["Remaining allowance", formatAmount(pre.remainingAllowance, d)],
                ["Vault balance", formatAmount(vault.balance, d)],
                ["Trips breaker", pre.wouldTripBreaker ? "yes" : "no"],
                ["Can escalate", pre.canEscalate ? "yes (relay execute ... --request)" : "no"],
              ], 2),
              ...(pre.reason && ERROR_HINTS[pre.reason] ? [`  Hint: ${ERROR_HINTS[pre.reason]}`] : []),
              `  ${advisory}`,
            ].join("\n"),
        );
        if (!pre.ok) process.exitCode = 2;
      }),
    );
}
