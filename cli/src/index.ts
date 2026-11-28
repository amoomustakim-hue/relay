#!/usr/bin/env node
// bigint-buffer (a transitive dependency of @solana/spl-token) warns on every start when its
// optional native binding is unavailable. The pure-JS fallback is fine; keep the CLI output clean.
const warn = console.warn;
console.warn = (...args: unknown[]) => {
  if (typeof args[0] === "string" && args[0].startsWith("bigint: Failed to load bindings")) return;
  warn(...args);
};

const { buildProgram } = await import("./program.js");

await buildProgram()
  .parseAsync(process.argv)
  .catch((e: unknown) => {
    process.stderr.write(`Error: ${e instanceof Error ? e.message : String(e)}\n`);
    process.exitCode = 1;
  });
