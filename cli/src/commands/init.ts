import fs from "node:fs";
import path from "node:path";
import { Command } from "commander";
import { action, globalOpts } from "../lib/context.js";
import { CLUSTER_RPC, CONFIG_FILE, DEFAULT_KEYPAIR, expandHome, inferCluster, RelayConfig, writeConfig } from "../lib/config.js";
import { Output } from "../lib/output.js";
import { parseCluster, parsePubkey } from "../lib/parse.js";

export function register(program: Command): void {
  program
    .command("init")
    .description(`Write ${CONFIG_FILE} in the current directory (uses the global --rpc, --keypair, --cluster)`)
    .option("--execution-account <ea>", "default Execution Account (used when <ea> is omitted or '.')")
    .option("--mint <mint>", "default token mint (used when <mint> is '.')")
    .option("--force", `overwrite an existing ${CONFIG_FILE}`)
    .addHelpText("after", `\nExample:\n  relay --cluster devnet --keypair ~/.config/solana/owner.json init --execution-account <ea> --mint <mint>`)
    .action(
      action(async (opts: { executionAccount?: string; mint?: string; force?: boolean }, cmd: Command) => {
        const g = globalOpts(cmd);
        const out = new Output(!!g.json);
        const cluster = g.cluster ? parseCluster(g.cluster) : g.rpc ? (inferCluster(g.rpc) ?? "devnet") : "devnet";
        const config: RelayConfig = {
          rpc: g.rpc ?? CLUSTER_RPC[cluster],
          keypair: g.keypair ?? DEFAULT_KEYPAIR,
          cluster,
        };
        if (opts.executionAccount) config.executionAccount = parsePubkey(opts.executionAccount, "--execution-account").toBase58();
        if (opts.mint) config.mint = parsePubkey(opts.mint, "--mint").toBase58();
        const file = writeConfig(process.cwd(), config, !!opts.force);
        const keypairExists = fs.existsSync(path.resolve(expandHome(config.keypair!)));
        if (!keypairExists) out.warn(`keypair file ${config.keypair} does not exist yet (create one with \`solana-keygen new -o ${config.keypair}\`).`);
        out.result({ ok: true, path: file, config }, () => [`Wrote ${file}`, JSON.stringify(config, null, 2)].join("\n"));
      }),
    );
}
