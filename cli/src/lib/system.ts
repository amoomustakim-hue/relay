import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** Find an executable on PATH (honours PATHEXT on Windows). */
export function findExecutable(name: string, env: NodeJS.ProcessEnv = process.env): string | null {
  const dirs = (env.PATH ?? env.Path ?? "").split(path.delimiter).filter(Boolean);
  const exts = process.platform === "win32" ? ["", ...(env.PATHEXT ?? ".EXE;.CMD;.BAT;.COM").split(";").map((e) => e.toLowerCase())] : [""];
  for (const dir of dirs) {
    for (const ext of exts) {
      const p = path.join(dir, name + ext);
      try {
        if (fs.statSync(p).isFile()) return p;
      } catch {
        /* not here */
      }
    }
  }
  return null;
}

/** Locate the RELAY repository root (directory containing Anchor.toml). */
export function findRepoRoot(start = process.cwd()): string | null {
  const candidates = [start, path.dirname(fileURLToPath(import.meta.url))];
  for (const c of candidates) {
    let dir = path.resolve(c);
    for (;;) {
      if (fs.existsSync(path.join(dir, "Anchor.toml")) && fs.existsSync(path.join(dir, "programs"))) return dir;
      const parent = path.dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
  }
  return null;
}
