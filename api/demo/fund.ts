// POST /api/demo/fund  { "owner": "<base58 wallet address>" }
// Vercel Serverless Function. See ../_lib/demo-fund.ts for the safeguards.
import { Connection } from "@solana/web3.js";
import { configFromEnv, handleFund, parseFunderKey, RateLimiter } from "../_lib/demo-fund";

const config = configFromEnv(process.env);
const funder = parseFunderKey(process.env.DEMO_FUNDER_SECRET_KEY);
const connection = new Connection(config.rpcUrl, "confirmed");
const ipLimiter = new RateLimiter(config.perIpPerHour);
const globalLimiter = new RateLimiter(config.perInstancePerHour);
const allowedOrigins = (process.env.DEMO_ALLOWED_ORIGINS ?? "").split(",").map((s) => s.trim()).filter(Boolean);

// Minimal request/response shapes so no @vercel/node dependency is needed.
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

export default async function handler(req: Req, res: Res) {
  const origin = typeof req.headers.origin === "string" ? req.headers.origin : "";
  if (origin && allowedOrigins.includes(origin)) {
    res.setHeader("access-control-allow-origin", origin);
    res.setHeader("vary", "origin");
    res.setHeader("access-control-allow-methods", "POST");
    res.setHeader("access-control-allow-headers", "content-type");
  }
  res.setHeader("cache-control", "no-store");
  if (req.method === "OPTIONS") return res.status(204).end();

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
    const result = await handleFund(req.method, ip, body, { connection, funder, config, ipLimiter, globalLimiter });
    if (result.status === 429 && "retryAfter" in result.body && result.body.retryAfter) {
      res.setHeader("retry-after", String(result.body.retryAfter));
    }
    return res.status(result.status).json(result.body);
  } catch (e) {
    console.error("demo fund failed", e);
    return res.status(503).json({ ok: false, error: "demo_unavailable" });
  }
}
