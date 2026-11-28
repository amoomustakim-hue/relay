import { Command } from "commander";
import { PublicKey } from "@solana/web3.js";
import { decodeRelayError, explorerAddress, explorerTx, RecordInfo } from "@relay-protocol/sdk";
import { action, Ctx, getContext, resolveEa } from "../lib/context.js";
import { CliError, ERROR_HINTS } from "../lib/errors.js";
import { amountJson, formatTime, kv, short, table } from "../lib/output.js";
import { parsePositiveInt } from "../lib/parse.js";
import { fetchAccountOrExplain } from "./account.js";

function recordJson(r: RecordInfo, decimals: number | undefined, ctx: Ctx) {
  return {
    address: r.address,
    executionAccount: r.executionAccount,
    agent: r.agent,
    agentAuthorization: r.agentAuthorization,
    outcome: r.outcome,
    amount: decimals === undefined ? { raw: r.amount.toString(), ui: null, decimals: null } : amountJson(r.amount, decimals),
    mint: r.mint,
    recipient: r.recipientOwner,
    destination: r.destination,
    targetProgram: r.targetProgram,
    purpose: r.purpose,
    intentHash: r.intentHash,
    requestId: r.requestId,
    nonce: r.nonce,
    slot: r.slot,
    timestamp: formatTime(r.timestamp),
    explorerUrl: explorerAddress(r.address, ctx.settings.cluster),
  };
}

async function mintDecimals(ctx: Ctx, ea: PublicKey): Promise<Map<string, number>> {
  const vaults = await ctx.client.listVaults(ea).catch(() => []);
  return new Map(vaults.map((v) => [v.mint.toBase58(), v.decimals]));
}

/** A base58 string that decodes to 32 bytes is an account address; signatures are 64 bytes. */
function asAddress(s: string): PublicKey | null {
  try {
    return new PublicKey(s);
  } catch {
    return null;
  }
}

export function register(program: Command): void {
  const tx = program.command("transaction").alias("tx").description("On-chain transaction records and transaction lookups (read-only)");

  tx.command("list")
    .description("List on-chain transaction records for an Execution Account, newest first")
    .argument("[ea]", "Execution Account address (default: relay.config.json executionAccount)")
    .option("--limit <n>", "show at most n records", "50")
    .addHelpText("after", "\nRecords exist for executed, blocked_by_breaker and approved_by_owner transfers. Rejected attempts\nare not stored on-chain; inspect their signature with `relay transaction inspect <signature>`.")
    .action(
      action(async (eaArg: string | undefined, opts: { limit: string }, cmd: Command) => {
        const limit = parsePositiveInt(opts.limit, "--limit", 1);
        const ctx = getContext(cmd);
        const ea = resolveEa(eaArg, ctx.settings);
        await fetchAccountOrExplain(ctx, ea);
        const [records, dec] = await Promise.all([ctx.client.listRecords(ea), mintDecimals(ctx, ea)]);
        const shown = records.slice(0, limit);
        const data = shown.map((r) => recordJson(r, dec.get(r.mint.toBase58()), ctx));
        ctx.out.result({ executionAccount: ea, total: records.length, count: data.length, records: data }, () =>
          [
            `Transaction records for ${ea.toBase58()} (${shown.length} of ${records.length}):`,
            table(
              ["TIME", "OUTCOME", "AMOUNT", "TO", "AGENT", "PURPOSE", "RECORD"],
              shown.map((r, i) => [formatTime(r.timestamp), r.outcome, data[i].amount.ui ?? `${r.amount} (raw)`, short(r.recipientOwner), short(r.agent), r.purpose, r.address.toBase58()]),
            ),
          ].join("\n"),
        );
      }),
    );

  tx.command("inspect")
    .description("Inspect a transaction record (by its address) or any transaction (by signature)")
    .argument("<recordOrSignature>", "TransactionRecord address, or a transaction signature")
    .option("--logs", "with a signature: print the program logs")
    .action(
      action(async (target: string, opts: { logs?: boolean }, cmd: Command) => {
        const ctx = getContext(cmd);
        const addr = asAddress(target.trim());
        if (addr) {
          let r: RecordInfo;
          try {
            r = await ctx.client.fetchRecord(addr);
          } catch (e) {
            if (/Account does not exist|has no data/i.test((e as Error).message))
              throw new CliError(`No transaction record at ${addr.toBase58()} on ${ctx.settings.cluster}.`, "It may have been closed by the owner, or pass a transaction signature instead.");
            if (/discriminator/i.test((e as Error).message)) throw new CliError(`${addr.toBase58()} is not a RELAY TransactionRecord.`);
            throw e;
          }
          const dec = (await mintDecimals(ctx, r.executionAccount)).get(r.mint.toBase58());
          const data = { kind: "record", ...recordJson(r, dec, ctx) };
          ctx.out.result(data, () =>
            [
              `Transaction record ${r.address.toBase58()}`,
              kv([
                ["Outcome", r.outcome],
                ["Amount", data.amount.ui ?? `${r.amount} (base units)`],
                ["Mint", r.mint.toBase58()],
                ["Recipient", r.recipientOwner.toBase58()],
                ["Destination", r.destination.toBase58()],
                ["Agent", r.agent.toBase58()],
                ["Execution Account", r.executionAccount.toBase58()],
                ["Purpose", r.purpose],
                ["Intent hash", r.intentHash ?? "none"],
                ["Request id", r.requestId],
                ["Nonce", r.nonce],
                ["Slot", r.slot],
                ["Time", formatTime(r.timestamp)],
                ["Explorer", data.explorerUrl],
              ], 2),
            ].join("\n"),
          );
          return;
        }

        if (!/^[1-9A-HJ-NP-Za-km-z]{64,90}$/.test(target.trim()))
          throw new CliError(`"${target}" is neither an account address nor a transaction signature.`);
        const sig = target.trim();
        const t = await ctx.connection.getTransaction(sig, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
        if (!t)
          throw new CliError(`Transaction ${sig} was not found on ${ctx.settings.cluster} (${ctx.settings.rpc}).`, "It never landed, is not yet confirmed, or belongs to another cluster (check --cluster).");
        const logs = t.meta?.logMessages ?? [];
        const keys = t.transaction.message.staticAccountKeys ?? [];
        const touchesRelay = keys.some((k) => k.equals(ctx.client.programId));
        const err = t.meta?.err ? decodeRelayError(t.meta.err, logs) : null;
        const data = {
          kind: "transaction",
          signature: sig,
          status: err ? "failed" : "success",
          landed: true,
          slot: t.slot,
          blockTime: t.blockTime ? formatTime(t.blockTime) : null,
          fee: t.meta?.fee ?? null,
          feePayer: keys[0] ?? null,
          invokesRelay: touchesRelay,
          error: err ? { ...err, hint: ERROR_HINTS[err.name] } : null,
          explorerUrl: explorerTx(sig, ctx.settings.cluster),
          logs: opts.logs ? logs : undefined,
        };
        ctx.out.result(data, () =>
          [
            `Transaction ${sig}`,
            kv([
              ["Status", err ? `FAILED on-chain: ${err.name}${err.code !== undefined ? ` (${err.code})` : ""}: ${err.message}` : "SUCCESS"],
              ["Slot", t.slot],
              ["Block time", data.blockTime ?? "-"],
              ["Fee", t.meta ? `${t.meta.fee} lamports` : "-"],
              ["Fee payer", keys[0]?.toBase58() ?? "-"],
              ["Invokes RELAY", touchesRelay ? "yes" : "no"],
              ["Explorer", data.explorerUrl],
            ], 2),
            ...(err && ERROR_HINTS[err.name] ? [`  Hint: ${ERROR_HINTS[err.name]}`] : []),
            ...(opts.logs ? ["  Logs:", ...logs.map((l) => `    ${l}`)] : []),
          ].join("\n"),
        );
      }),
    );
}
