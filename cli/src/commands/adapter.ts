import { Command } from "commander";
import { action, globalOpts } from "../lib/context.js";
import { Output, table } from "../lib/output.js";

export interface AdapterInfo {
  id: string;
  status: "built-in" | "planned";
  program: string | null;
  operations: string[];
  description: string;
}

/** Execution adapters. v1 of RELAY Core supports exactly one target: SPL Token transfers. */
export const ADAPTERS: AdapterInfo[] = [
  {
    id: "spl-token-transfer@1.0.0",
    status: "built-in",
    program: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
    operations: ["transfer"],
    description: "SPL Token transfer from a vault to an approved recipient (execute_transfer / request_transfer)",
  },
  // v2 external adapter programs (docs/architecture/ARCHITECTURE.md §6): designed, not built.
  { id: "jupiter", status: "planned", program: null, operations: ["swap"], description: "v2 external adapter: swaps via Jupiter (bounded-funds handoff)" },
  { id: "orca", status: "planned", program: null, operations: ["swap"], description: "v2 external adapter: Orca pools (bounded-funds handoff)" },
  { id: "kamino", status: "planned", program: null, operations: ["deposit", "withdraw"], description: "v2 external adapter: Kamino lending/vaults (bounded-funds handoff)" },
];

export function register(program: Command): void {
  const adapter = program.command("adapter").description("Execution adapters (target programs agents may call)");
  adapter
    .command("list")
    .description("List the built-in adapter and planned adapters")
    .action(
      action(async (_opts: unknown, cmd: Command) => {
        const out = new Output(!!globalOpts(cmd).json);
        out.result({ adapters: ADAPTERS }, () =>
          [
            table(
              ["ADAPTER", "STATUS", "PROGRAM", "OPS", "DESCRIPTION"],
              ADAPTERS.map((a) => [a.id, a.status, a.program ?? "-", a.operations.join(","), a.description]),
            ),
            "",
            "Only built-in adapters are enforced by the deployed program; planned adapters are not available yet.",
          ].join("\n"),
        );
      }),
    );
}
