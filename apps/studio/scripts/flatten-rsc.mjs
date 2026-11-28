// Next 16 static export writes per-segment RSC payloads as `__next.<seg>/__PAGE__.txt`, but the
// client router prefetches `__next.<seg>.__PAGE__.txt`. On a plain static host (GitHub Pages)
// that 404s and client navigation falls back to full page loads. Copy each nested payload to its
// flat name so both spellings resolve.
import fs from "node:fs";
import path from "node:path";

const out = path.resolve(process.argv[2] ?? "out");
let copied = 0;

function filesUnder(dir, prefix = "") {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? filesUnder(path.join(dir, e.name), `${prefix}${e.name}.`) : [[path.join(dir, e.name), `${prefix}${e.name}`]],
  );
}

function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!e.isDirectory()) continue;
    const full = path.join(dir, e.name);
    if (e.name.startsWith("__next.")) {
      for (const [src, rel] of filesUnder(full)) {
        const dest = path.join(dir, `${e.name}.${rel}`);
        if (!fs.existsSync(dest)) {
          fs.copyFileSync(src, dest);
          copied++;
        }
      }
    } else if (e.name !== "_next") {
      walk(full);
    }
  }
}

if (!fs.existsSync(out)) throw new Error(`${out} not found; run next build first`);
walk(out);
console.log(`flatten-rsc: ${copied} segment payload(s) copied in ${out}`);
