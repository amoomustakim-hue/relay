import fs from "node:fs";
import path from "node:path";
import readline from "node:readline/promises";
import { spawn, spawnSync } from "node:child_process";
import { Command } from "commander";
import { RELAY_PROGRAM_ID } from "@relay-protocol/sdk";
import { action, globalOpts } from "../lib/context.js";
import { CliError } from "../lib/errors.js";
import { Output, table } from "../lib/output.js";
import { findExecutable, findRepoRoot } from "../lib/system.js";

export const VALIDATOR_INSTALL = `solana-test-validator was not found on PATH.

Install the Solana (Agave) CLI, which includes solana-test-validator:

  Linux / macOS:
    sh -c "$(curl -sSfL https://release.anza.xyz/stable/install)"
    export PATH="$HOME/.local/share/solana/install/active_release/bin:$PATH"
    solana-test-validator --version

  Windows: solana-test-validator does not run natively. Use WSL2:
    wsl --install -d Ubuntu          (PowerShell as Administrator, then reboot)
    # inside the Ubuntu shell:
    sudo apt-get update && sudo apt-get install -y build-essential pkg-config libudev-dev curl
    sh -c "$(curl -sSfL https://release.anza.xyz/stable/install)"
    export PATH="$HOME/.local/share/solana/install/active_release/bin:$PATH"
    # then run \`relay dev\` from the repo inside WSL

Then build the program (needs Anchor): anchor build   -> target/deploy/relay_core.so
Docs: https://solana.com/docs/intro/installation`;

/** Arguments for solana-test-validator with RELAY Core preloaded at its program id. */
export function validatorArgs(soPath: string, opts: { ledger: string; reset: boolean; programId?: string }): string[] {
  const args = ["--bpf-program", opts.programId ?? RELAY_PROGRAM_ID.toBase58(), soPath, "--ledger", opts.ledger];
  if (opts.reset) args.push("--reset");
  return args;
}

function runStep(name: string, cmd: string, cwd: string, json: boolean): { name: string; command: string; status: "passed" | "failed"; exitCode: number | null; output?: string } {
  if (!json) process.stdout.write(`\n==> ${name}: ${cmd}\n`);
  const r = spawnSync(cmd, { cwd, shell: true, stdio: json ? "pipe" : "inherit", encoding: "utf8", env: process.env });
  const output = json ? `${r.stdout ?? ""}${r.stderr ?? ""}`.split(/\r?\n/).slice(-30).join("\n") : undefined;
  return { name, command: cmd, status: r.status === 0 ? "passed" : "failed", exitCode: r.status, output };
}

export function register(program: Command): void {
  program
    .command("dev")
    .description("Start a local solana-test-validator with RELAY Core loaded at its program id")
    .option("--so <path>", "program binary (default: <repo>/target/deploy/relay_core.so)")
    .option("--ledger <dir>", "ledger directory (default: <repo>/test-ledger)")
    .option("--reset", "start from a fresh ledger")
    .option("--dry-run", "print the validator command without starting it")
    .addHelpText("after", "\nAfterwards point the CLI at it with: relay --cluster localnet <command>")
    .action(
      action(async (opts: { so?: string; ledger?: string; reset?: boolean; dryRun?: boolean }, cmd: Command) => {
        const out = new Output(!!globalOpts(cmd).json);
        const validator = findExecutable("solana-test-validator");
        const root = findRepoRoot() ?? process.cwd();
        const so = path.resolve(opts.so ?? path.join(root, "target", "deploy", "relay_core.so"));
        const ledger = path.resolve(opts.ledger ?? path.join(root, "test-ledger"));
        const args = validatorArgs(so, { ledger, reset: !!opts.reset });
        if (!validator) throw new CliError(VALIDATOR_INSTALL, undefined, 1);
        if (!fs.existsSync(so))
          throw new CliError(`Program binary not found: ${so}`, "Build it with `anchor build` from the repo root, or pass --so <path>.");
        if (opts.dryRun) {
          out.result({ validator, args, rpc: "http://127.0.0.1:8899" }, `${validator} ${args.join(" ")}`);
          return;
        }
        out.info(`Starting ${validator}\n  program ${RELAY_PROGRAM_ID.toBase58()} <- ${so}\n  ledger  ${ledger}\n  RPC     http://127.0.0.1:8899  (use: relay --cluster localnet ...)\n  Ctrl+C to stop.\n`);
        const child = spawn(validator, args, { stdio: "inherit" });
        const stop = () => child.kill("SIGINT");
        process.on("SIGINT", stop);
        process.on("SIGTERM", stop);
        const code: number = await new Promise((resolve) => child.on("exit", (c) => resolve(c ?? 0)));
        process.exitCode = code;
      }),
    );

  program
    .command("test")
    .description("Run the repository checks available locally (SDK tests; Rust tests if cargo is installed)")
    .action(
      action(async (_opts: unknown, cmd: Command) => {
        const json = !!globalOpts(cmd).json;
        const out = new Output(json);
        const root = findRepoRoot();
        if (!root) throw new CliError("Could not find the RELAY repository (no Anchor.toml above the current directory).", "Run `relay test` from inside a RELAY checkout.");
        const steps: { name: string; command: string; status: "passed" | "failed" | "skipped"; exitCode?: number | null; reason?: string; output?: string }[] = [];
        if (findExecutable("pnpm")) steps.push(runStep("sdk", "pnpm --filter @relay-protocol/sdk test", root, json));
        else steps.push({ name: "sdk", command: "pnpm --filter @relay-protocol/sdk test", status: "skipped", reason: "pnpm not found on PATH (npm i -g pnpm)" });
        if (findExecutable("cargo")) {
          steps.push(runStep("relay-policies", "cargo test -p relay-policies", root, json));
          if (fs.existsSync(path.join(root, "target", "deploy", "relay_core.so")))
            steps.push(runStep("relay-core", "cargo test -p relay-core", root, json));
          else steps.push({ name: "relay-core", command: "cargo test -p relay-core", status: "skipped", reason: "target/deploy/relay_core.so missing; run `anchor build` first" });
        } else {
          steps.push({ name: "rust", command: "cargo test", status: "skipped", reason: "cargo not found on PATH (install Rust: https://rustup.rs)" });
        }
        const failed = steps.filter((s) => s.status === "failed").length;
        out.result({ ok: failed === 0, steps }, () =>
          ["", "Summary:", table(["CHECK", "STATUS", "COMMAND", "NOTE"], steps.map((s) => [s.name, s.status.toUpperCase(), s.command, s.reason ?? (s.exitCode ? `exit ${s.exitCode}` : "")]), 2)].join("\n"),
        );
        if (failed) process.exitCode = 1;
      }),
    );

  program
    .command("deploy")
    .description("Trigger the GitHub Actions workflow deploy-devnet.yml (program keys stay in GitHub secrets)")
    .option("--ref <branch>", "git ref to deploy (default: the repository's default branch)")
    .option("-y, --yes", "do not ask for confirmation")
    .addHelpText("after", "\nThis CLI never handles program or deployer keys; the workflow reads them from repository secrets.")
    .action(
      action(async (opts: { ref?: string; yes?: boolean }, cmd: Command) => {
        const out = new Output(!!globalOpts(cmd).json);
        const gh = findExecutable("gh");
        if (!gh)
          throw new CliError(
            "The GitHub CLI (gh) is not installed, so the deploy workflow cannot be triggered from here.",
            "Install gh (https://cli.github.com) and run `gh auth login`, then `relay deploy`. Or open the repository on GitHub -> Actions -> \"Deploy to Devnet\" -> Run workflow.",
          );
        const args = ["workflow", "run", "deploy-devnet.yml", ...(opts.ref ? ["--ref", opts.ref] : [])];
        if (!opts.yes) {
          if (!process.stdin.isTTY) throw new CliError("Refusing to deploy without confirmation in a non-interactive shell.", "Pass --yes to confirm.");
          const rl = readline.createInterface({ input: process.stdin, output: process.stderr });
          const answer = await rl.question(`Trigger Devnet deploy of RELAY Core (${RELAY_PROGRAM_ID.toBase58()})${opts.ref ? ` from ${opts.ref}` : ""} via GitHub Actions? [y/N] `);
          rl.close();
          if (!/^y(es)?$/i.test(answer.trim())) {
            out.result({ ok: false, triggered: false, reason: "cancelled" }, "Cancelled.");
            process.exitCode = 1;
            return;
          }
        }
        const r = spawnSync(gh, args, { encoding: "utf8", cwd: findRepoRoot() ?? process.cwd() });
        if (r.status !== 0)
          throw new CliError(`gh ${args.join(" ")} failed: ${(r.stderr || r.stdout || "").trim()}`, "Check `gh auth status` and that you have write access to the repository.");
        out.result({ ok: true, triggered: true, workflow: "deploy-devnet.yml", ref: opts.ref ?? null }, [
          `Triggered deploy-devnet.yml${opts.ref ? ` on ${opts.ref}` : ""}.`,
          "  Follow it with: gh run list --workflow deploy-devnet.yml   /   gh run watch",
        ].join("\n"));
      }),
    );
}
