// Regenerates packages/sdk/src/idl.ts and relay_core_types.ts from `anchor build` output.
// Usage: anchor build && node scripts/sync-idl.mjs
import fs from "node:fs";

const idl = JSON.parse(fs.readFileSync("target/idl/relay_core.json", "utf8"));
fs.writeFileSync(
  "packages/sdk/src/idl.ts",
  `// Generated from target/idl/relay_core.json by scripts/sync-idl.mjs. Do not edit.\nimport type { RelayCore } from "./relay_core_types.js";\n\nexport const IDL = ${JSON.stringify(idl, null, 2)} as unknown as RelayCore;\n`,
);
fs.copyFileSync("target/types/relay_core.ts", "packages/sdk/src/relay_core_types.ts");
console.log(`synced IDL for ${idl.address} (${idl.instructions.length} instructions)`);
