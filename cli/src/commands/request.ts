import { Command } from "commander";
import { PublicKey } from "@solana/web3.js";
import { RequestInfo } from "@relay-protocol/sdk";
import { action, Ctx, getContext, ownerTx, printTx, resolveEa } from "../lib/context.js";
import { CliError } from "../lib/errors.js";
import { formatAmount, formatTime, short, table } from "../lib/output.js";
import { parsePubkey } from "../lib/parse.js";
import { fetchAccountOrExplain, requestJson } from "./account.js";

async function fetchRequestOrExplain(ctx: Ctx, request: PublicKey): Promise<RequestInfo> {
  try {
    return await ctx.client.fetchRequest(request);
  } catch (e) {
    if (/Account does not exist|has no data/i.test((e as Error).message))
      throw new CliError(`No pending request at ${request.toBase58()} on ${ctx.settings.cluster}.`, "It may already be approved or denied (the account is closed). See `relay request list <ea>`.");
    throw e;
  }
}

async function decimalsFor(ctx: Ctx, r: RequestInfo): Promise<number | undefined> {
  try {
    return (await ctx.client.fetchVault(r.executionAccount, r.mint)).decimals;
  } catch {
    return undefined;
  }
}

export function register(program: Command): void {
  const request = program.command("request").description("Escalation requests: agent transfers above max-per-tx that need owner approval");

  request
    .command("list")
    .description("List pending requests on an Execution Account (read-only)")
    .argument("[ea]", "Execution Account address (default: relay.config.json executionAccount)")
    .action(
      action(async (eaArg: string | undefined, _opts: unknown, cmd: Command) => {
        const ctx = getContext(cmd);
        const ea = resolveEa(eaArg, ctx.settings);
        await fetchAccountOrExplain(ctx, ea);
        const [requests, vaults] = await Promise.all([ctx.client.listRequests(ea), ctx.client.listVaults(ea)]);
        const dec = new Map(vaults.map((v) => [v.mint.toBase58(), v.decimals]));
        const now = BigInt(Math.floor(Date.now() / 1000));
        const data = requests.map((r) => requestJson(r, dec.get(r.mint.toBase58()), now));
        ctx.out.result({ executionAccount: ea, count: data.length, requests: data }, () =>
          [
            `Pending requests on ${ea.toBase58()}:`,
            table(
              ["REQUEST", "AGENT", "AMOUNT", "MINT", "RECIPIENT", "EXPIRES", "PURPOSE"],
              requests.map((r, i) => [
                r.address.toBase58(),
                short(r.agent),
                data[i].amount.ui ?? `${r.amount} (raw)`,
                short(r.mint),
                r.recipientOwner.toBase58(),
                (data[i].expired ? "EXPIRED " : "") + formatTime(r.expiresAt),
                r.purpose,
              ]),
            ),
          ].join("\n"),
        );
      }),
    );

  request
    .command("approve")
    .description("Owner approves a pending request: tokens move now (signer = owner)")
    .argument("<requestPk>", "request account address")
    .action(
      action(async (reqArg: string, _opts: unknown, cmd: Command) => {
        const ctx = getContext(cmd, { signer: true });
        const reqPk = parsePubkey(reqArg, "request address");
        const r = await fetchRequestOrExplain(ctx, reqPk);
        if (BigInt(Math.floor(Date.now() / 1000)) >= r.expiresAt)
          throw new CliError(`Request expired at ${formatTime(r.expiresAt)} and can no longer be approved.`, `Clean it up with \`relay request deny ${reqPk.toBase58()}\`.`);
        const d = await decimalsFor(ctx, r);
        const res = await ownerTx(ctx, () => ctx.client.approveRequest(reqPk));
        const rec = await ctx.client.fetchRecord(res.record);
        const amt = d === undefined ? `${r.amount} base units` : formatAmount(r.amount, d);
        printTx(ctx, `APPROVED: ${amt} sent to ${r.recipientOwner.toBase58()} (outcome: ${rec.outcome})`, res, { ...requestJson(r, d), request: reqPk, outcome: rec.outcome, record: res.record }, [
          `  Purpose:   ${r.purpose}`,
          `  Record:    ${res.record.toBase58()}`,
        ]);
      }),
    );

  request
    .command("deny")
    .description("Owner or guardian denies a pending request (also cleans up expired ones; rent returns to the payer)")
    .argument("<requestPk>", "request account address")
    .action(
      action(async (reqArg: string, _opts: unknown, cmd: Command) => {
        const ctx = getContext(cmd, { signer: true });
        const reqPk = parsePubkey(reqArg, "request address");
        const r = await fetchRequestOrExplain(ctx, reqPk);
        const d = await decimalsFor(ctx, r);
        const res = await ownerTx(ctx, () => ctx.client.denyRequest(reqPk));
        printTx(ctx, `DENIED request ${reqPk.toBase58()}: no tokens moved`, res, { ...requestJson(r, d), request: reqPk, outcome: "denied" });
      }),
    );
}
