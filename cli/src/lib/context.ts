import fs from "node:fs";
import { Command } from "commander";
import { Connection, Keypair, PublicKey, Transaction, VersionedTransaction } from "@solana/web3.js";
import { explorerTx, keypairFromJson, KeypairWallet, RelayClient, RelayError, RelayWallet, TxResult, VaultInfo } from "@relay-protocol/sdk";
import { GlobalOptions, loadConfig, resolveSettings, Settings } from "./config.js";
import { CliError, ERROR_HINTS } from "./errors.js";
import { Output, TxFailure } from "./output.js";
import { parsePubkey } from "./parse.js";

/**
 * A wallet that can identify an address but never signs. Used for read-only commands so they
 * never need (or touch) a private key.
 */
export class ReadOnlyWallet implements RelayWallet {
  constructor(readonly publicKey: PublicKey = PublicKey.default) {}
  async signTransaction<T extends Transaction | VersionedTransaction>(_tx: T): Promise<T> {
    throw new CliError("This command is read-only and cannot sign transactions.");
  }
  async signAllTransactions<T extends Transaction | VersionedTransaction>(_txs: T[]): Promise<T[]> {
    throw new CliError("This command is read-only and cannot sign transactions.");
  }
}

export function loadKeypair(file: string): Keypair {
  if (!fs.existsSync(file))
    throw new CliError(
      `Keypair file not found: ${file}`,
      "Pass --keypair <path>, set \"keypair\" in relay.config.json (`relay init --keypair <path>`), or create one with `solana-keygen new`.",
    );
  try {
    return keypairFromJson(fs.readFileSync(file, "utf8"));
  } catch (e) {
    throw new CliError(`Could not read keypair ${file}: ${(e as Error).message}`, "Expected a Solana CLI keypair file (JSON array of 64 bytes).");
  }
}

export interface Ctx {
  settings: Settings;
  out: Output;
  client: RelayClient;
  connection: Connection;
  /** The signer's public key (or the read-only identity). */
  me: PublicKey;
}

export function globalOpts(cmd: Command): GlobalOptions {
  return cmd.optsWithGlobals() as GlobalOptions;
}

export function getSettings(cmd: Command): Settings {
  return resolveSettings(globalOpts(cmd), loadConfig(process.cwd()));
}

/**
 * Build an SDK client. `signer: true` loads the --keypair; otherwise a read-only wallet is used
 * (optionally identifying as `readAs`, e.g. an agent public key for `relay simulate`).
 */
export function getContext(cmd: Command, opts: { signer?: boolean; readAs?: PublicKey } = {}): Ctx {
  const settings = getSettings(cmd);
  const out = new Output(settings.json);
  if (settings.cluster === "mainnet-beta")
    out.warn("RELAY Core is currently deployed on Devnet only; mainnet-beta calls will fail unless you pass a program you deployed yourself.");
  const connection = new Connection(settings.rpc, "confirmed");
  const wallet: RelayWallet = opts.signer ? new KeypairWallet(loadKeypair(settings.keypairPath)) : new ReadOnlyWallet(opts.readAs);
  const client = new RelayClient(connection, wallet, { cluster: settings.cluster, commitment: "confirmed" });
  return { settings, out, client, connection, me: wallet.publicKey };
}

/** Wrap a Commander action: consistent error output and exit codes. */
export function action<A extends unknown[]>(fn: (...args: A) => Promise<void>): (...args: A) => Promise<void> {
  return async (...args: A) => {
    const cmd = args[args.length - 1] as Command;
    let json = false;
    try {
      json = !!globalOpts(cmd).json;
    } catch {
      /* ignore */
    }
    try {
      await fn(...args);
    } catch (e) {
      new Output(json).error(e);
      process.exitCode = e instanceof CliError ? e.exitCode : 1;
    }
  };
}

/** Use the positional value, or the relay.config.json default when it is omitted or ".". */
export function resolveEa(value: string | undefined, settings: Settings): PublicKey {
  if (value && value !== ".") return parsePubkey(value, "Execution Account");
  if (settings.config.executionAccount) return parsePubkey(settings.config.executionAccount, "Execution Account");
  throw new CliError("No Execution Account given.", "Pass it as an argument or set a default with `relay init --execution-account <ea> --force`.");
}

export function resolveMint(value: string | undefined, settings: Settings): PublicKey {
  if (value && value !== ".") return parsePubkey(value, "mint");
  if (settings.config.mint) return parsePubkey(settings.config.mint, "mint");
  throw new CliError("No mint given.", "Pass it as an argument or set a default with `relay init --mint <mint> --force`.");
}

/** Determine whether a signature reached the chain. */
export async function signatureLanded(connection: Connection, signature: string): Promise<boolean | null> {
  try {
    const st = await connection.getSignatureStatuses([signature], { searchTransactionHistory: true });
    return st.value[0] ? true : false;
  } catch {
    return null;
  }
}

/** Convert a failed SDK TxResult into a TxFailure with hint + explorer link. */
export function txFailure(ctx: Ctx, res: TxResult): TxFailure {
  const err = res.error ?? { name: "TransactionFailed", message: "unknown error", source: "solana" as const };
  return new TxFailure({
    name: err.name,
    message: err.message,
    code: err.code,
    source: err.source,
    hint: ERROR_HINTS[err.name],
    signature: res.signature,
    explorerUrl: res.signature ? (res.explorerUrl ?? explorerTx(res.signature, ctx.settings.cluster)) : undefined,
    landed: res.landed,
    logs: res.logs,
  });
}

/**
 * Run an owner-side SDK call (which throws RelayError on failure) and turn failures into a
 * TxFailure that says whether the transaction landed on-chain.
 */
export async function ownerTx<T>(ctx: Ctx, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof RelayError) {
      const landed = e.signature ? await signatureLanded(ctx.connection, e.signature) : false;
      throw new TxFailure({
        name: e.info.name,
        message: e.info.message,
        code: e.info.code,
        source: e.info.source,
        hint: ERROR_HINTS[e.info.name],
        signature: e.signature,
        explorerUrl: e.signature ? explorerTx(e.signature, ctx.settings.cluster) : undefined,
        landed,
        logs: e.logs,
      });
    }
    throw e;
  }
}

/** Fetch a vault (for its on-chain decimals and balance), with an actionable error if missing. */
export async function getVault(ctx: Ctx, ea: PublicKey, mint: PublicKey): Promise<VaultInfo> {
  try {
    return await ctx.client.fetchVault(ea, mint);
  } catch (e) {
    if (/Account does not exist|has no data/i.test((e as Error).message))
      throw new CliError(
        `Mint ${mint.toBase58()} is not registered on Execution Account ${ea.toBase58()} (or the account does not exist on ${ctx.settings.cluster}).`,
        `Register it with \`relay account register-asset ${ea.toBase58()} ${mint.toBase58()}\`, and check --cluster/--rpc.`,
      );
    throw e;
  }
}

/** Standard success output for a signed transaction. */
export function printTx(ctx: Ctx, summary: string, res: TxResult, extra: Record<string, unknown> = {}, extraHuman: string[] = []): void {
  const explorerUrl = res.explorerUrl ?? (res.signature ? explorerTx(res.signature, ctx.settings.cluster) : undefined);
  ctx.out.result({ ok: res.ok, signature: res.signature, explorerUrl, ...extra }, () =>
    [summary, ...extraHuman, `  Signature: ${res.signature ?? "-"}`, `  Explorer:  ${explorerUrl ?? "-"}`].join("\n"),
  );
}
