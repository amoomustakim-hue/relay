// POST /api/demo/fund  { "owner": "<base58 wallet address>" }
// Vercel Serverless Function. See ../_lib/demo-fund.ts for the safeguards.
// Dependencies are loaded lazily so a startup failure returns a JSON error instead of crashing.

type Lib = typeof import("../_lib/demo-fund.js");
type Web3 = typeof import("@solana/web3.js");

interface Req {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
}
interface Res {
  status(code: number): Res;
  setHeader(name: string, value: string): void;
  json(body: unknown): void;
  end(): void;
}

let state:
  | {
      lib: Lib;
      deps: import("../_lib/demo-fund.js").FundDeps;
    }
  | undefined;

async function init() {
  if (state) return state;
  const lib: Lib = await import("../_lib/demo-fund.js");
  const web3: Web3 = await import("@solana/web3.js");
  const config = lib.configFromEnv(process.env);
  state = {
    lib,
    deps: {
      connection: new web3.Connection(config.rpcUrl, "confirmed"),
      funder: lib.parseFunderKey(process.env.DEMO_FUNDER_SECRET_KEY),
      config,
      ipLimiter: new lib.RateLimiter(config.perIpPerHour),
      globalLimiter: new lib.RateLimiter(config.perInstancePerHour),
    },
  };
  return state;
}

export default async function handler(req: Req, res: Res) {
  const allowedOrigins = (process.env.DEMO_ALLOWED_ORIGINS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const origin = typeof req.headers.origin === "string" ? req.headers.origin : "";
  if (origin && allowedOrigins.includes(origin)) {
    res.setHeader("access-control-allow-origin", origin);
    res.setHeader("vary", "origin");
    res.setHeader("access-control-allow-methods", "POST");
    res.setHeader("access-control-allow-headers", "content-type");
  }
  res.setHeader("cache-control", "no-store");
  if (req.method === "OPTIONS") return res.status(204).end();

  let s: Awaited<ReturnType<typeof init>>;
  try {
    s = await init();
  } catch (e) {
    console.error("demo fund init failed", e);
    return res.status(503).json({ ok: false, error: "demo_unavailable", detail: `init_failed: ${String((e as Error)?.message ?? e).slice(0, 300)}` });
  }

  const fwd = req.headers["x-forwarded-for"];
  const ip = (Array.isArray(fwd) ? fwd[0] : fwd ?? "unknown").split(",")[0].trim();
  let body = req.body;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch {
      body = null;
    }
  }
  try {
    const result = await s.lib.handleFund(req.method, ip, body, s.deps);
    if (result.status === 429 && "retryAfter" in result.body && result.body.retryAfter) {
      res.setHeader("retry-after", String(result.body.retryAfter));
    }
    return res.status(result.status).json(result.body);
  } catch (e) {
    console.error("demo fund failed", e);
    return res.status(503).json({ ok: false, error: "demo_unavailable" });
  }
}
