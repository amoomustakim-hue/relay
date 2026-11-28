import { createRequire } from "node:module";
import { Command, Option } from "commander";
import { register as registerAccount } from "./commands/account.js";
import { register as registerAdapter } from "./commands/adapter.js";
import { register as registerAgent } from "./commands/agent.js";
import { register as registerExecute } from "./commands/execute.js";
import { register as registerInit } from "./commands/init.js";
import { register as registerPolicy } from "./commands/policy.js";
import { register as registerRequest } from "./commands/request.js";
import { register as registerTooling } from "./commands/tooling.js";
import { register as registerTransaction } from "./commands/transaction.js";
import { CLUSTERS } from "./lib/parse.js";

const pkg = createRequire(import.meta.url)("../package.json") as { version: string };

export function buildProgram(): Command {
  const program = new Command("relay")
    .description("RELAY: programmable Execution Accounts with on-chain agent permissions on Solana")
    .version(pkg.version, "-V, --version")
    .option("--rpc <url>", "RPC endpoint (default: relay.config.json rpc, else the --cluster's public RPC)")
    .option("--keypair <path>", "signer keypair file (default: relay.config.json keypair, else ~/.config/solana/id.json)")
    .addOption(new Option("--cluster <cluster>", "cluster for defaults and Explorer links").choices([...CLUSTERS]))
    .option("--json", "machine-readable JSON output on stdout")
    .showHelpAfterError("(run with --help for usage)")
    .addHelpText(
      "after",
      `
Configuration: flags > ./relay.config.json (see \`relay init\`) > defaults (devnet).
Amounts are decimal token units (e.g. 12.5), converted with the mint's on-chain decimals.
Where an argument is <ea> or <mint>, '.' uses the default from relay.config.json.

Examples:
  relay init --execution-account <ea> --mint <mint>
  relay account inspect <ea>
  relay agent authorize <ea> <agent> --label payroll-bot --expires 2026-12-31
  relay policy set <ea> <agent> <mint> --max-per-tx 50 --daily 300 --approval 500
  relay --keypair agent.json execute <ea> <mint> <recipient> 20 --purpose "invoice #1042"
  relay simulate <ea> <mint> <recipient> 100 --agent <agent>`,
    );

  registerInit(program);
  registerAccount(program);
  registerAgent(program);
  registerPolicy(program);
  registerExecute(program);
  registerRequest(program);
  registerTransaction(program);
  registerAdapter(program);
  registerTooling(program);
  return program;
}

/** All leaf commands as space-separated paths, e.g. "account inspect". */
export function commandPaths(cmd: Command, prefix: string[] = []): string[] {
  return cmd.commands.flatMap((c) => {
    const p = [...prefix, c.name()];
    return c.commands.length ? commandPaths(c, p) : [p.join(" ")];
  });
}
