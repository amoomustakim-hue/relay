"use client";

import Link from "next/link";
import { useRef } from "react";
import { useScrollProgress } from "@/lib/motion";
import { GITHUB_URL } from "@/lib/constants";
import { Mascot, Pill, Wordmark } from "../brand";
import { cx } from "../ui";
import { Face, Rise, ScrollWords } from "./parts";
import { DOC, Panel } from "./sections1";

// 8 ---------------------------------------------------------------- colour-in flow + proof
// Signatures copied verbatim from docs/devnet-proof.md.
const PROOF = [
  { step: "Agent pays 20 within its limits", result: "executed", tone: "bg-teal/25 text-good", sig: "2Tnky2mQTnLcH5zWpUbZFodttr6asrMRtvqADV5KfW9JucWJb3GFBXZLS75PbJEgzURQzBzckmqTbiqh2VCCnoRA" },
  { step: "Agent pays 100, over its 50 limit", result: "ExceedsPerTransactionLimit", tone: "bg-coral/25 text-bad", sig: "3kpwYeYFwdtCVzL3Uwgy2bPvwq4d8gqMqHrTfnmQzTNo2Gx4K5pekohHMkQjh7CqqUo5tybBed9aigjtevpagdji" },
  { step: "Agent pays a wallet nobody approved", result: "RecipientNotApproved", tone: "bg-coral/25 text-bad", sig: "3uKHc4Gp7CxnN73tiG6e7rSxYEWTEgrJ7R5WA2K3BAqFJ5g9rY9UaynMvQHfSMs7gp2tDr56LM1Y4Xp9oAKU1RVV" },
  { step: "Revoked agent tries to pay 1", result: "AgentRevoked", tone: "bg-coral/25 text-bad", sig: "4PvfQ6Z9qRKnBi2FpeG4mvsKAmAXAZUrnhghbMdsZYTfhfa7uCpzDsGiVgAPyyPJ9JEwaKhyqPfgn5FMAdH1dsXG" },
];

function FlowArt({ p }: { p: number }) {
  // Grey line-art; the colour layer fades in with scroll progress.
  const node = (x: number, y: number, w: number, label: string, fill: string, ink = "#12131c") => (
    <g>
      <rect x={x} y={y} width={w} height="64" rx="32" fill={fill} stroke="#12131c" strokeWidth="3" />
      <text x={x + w / 2} y={y + 39} textAnchor="middle" fontSize="18" fontWeight="700" fill={ink} fontFamily="inherit">
        {label}
      </text>
    </g>
  );
  const layer = (color: boolean) => (
    <g opacity={color ? p : 1}>
      <path d="M190 120 H300" stroke={color ? "#7b6cf0" : "#c9c6d3"} strokeWidth="5" strokeDasharray="2 10" strokeLinecap="round" />
      <path d="M510 120 H610" stroke={color ? "#2ec4b6" : "#c9c6d3"} strokeWidth="5" strokeLinecap="round" />
      <path d="M405 152 V220 H610" stroke={color ? "#ff7a59" : "#c9c6d3"} strokeWidth="5" strokeLinecap="round" fill="none" />
      {node(20, 88, 170, "Agent", color ? "#ffd60a" : "#fff")}
      {node(300, 88, 210, "RELAY program", color ? "#7b6cf0" : "#fff", color ? "#fff" : "#12131c")}
      {node(610, 88, 170, "Supplier", color ? "#2ec4b6" : "#fff")}
      {node(610, 188, 170, "Blocked", color ? "#ff7a59" : "#fff")}
      <text x="560" y="110" textAnchor="middle" fontSize="14" fill="#5d5f6e">
        ok
      </text>
      <text x="470" y="210" textAnchor="middle" fontSize="14" fill="#5d5f6e">
        over limit
      </text>
    </g>
  );
  return (
    <svg viewBox="0 0 800 280" className="w-full" role="img" aria-label="An agent's payment goes through the RELAY program, which either pays the supplier or blocks it.">
      {layer(false)}
      {layer(true)}
    </svg>
  );
}

export function ColourIn() {
  const ref = useRef<HTMLDivElement>(null);
  const p = useScrollProgress(ref, 0.95, 0.4);
  return (
    <Panel className="bg-cream px-4 py-24 sm:py-32">
      <div className="mx-auto max-w-5xl">
        <ScrollWords text="The program sits between your agent and your money" className="mx-auto max-w-4xl text-center font-display text-[clamp(2rem,5vw,3.6rem)] font-bold leading-[1.03] tracking-[-0.04em]" />
        <div ref={ref} className="mt-12 rounded-[36px] bg-panel p-4 ring-1 ring-line sm:p-8">
          <FlowArt p={p} />
        </div>
        <Rise className="mt-6">
          <div className="rounded-[36px] bg-navy p-6 text-white sm:p-9">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <span className="rounded-full bg-sun px-3 py-1 text-[11px] font-bold text-navy">LIVE ON DEVNET</span>
                <h3 className="mt-3 font-display text-[clamp(1.6rem,3.5vw,2.4rem)] font-bold leading-tight tracking-tight">Don&apos;t trust the page. Read the chain.</h3>
              </div>
              <a href={DOC("docs/devnet-proof.md")} target="_blank" rel="noreferrer" className="text-sm font-semibold text-sun underline-offset-4 hover:underline">
                All 20 transactions →
              </a>
            </div>
            <ul className="mt-6 divide-y divide-white/10">
              {PROOF.map((r) => (
                <li key={r.sig} className="flex flex-col gap-2 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                  <span className="text-[15px]">{r.step}</span>
                  <span className="flex items-center gap-3">
                    <span className={cx("rounded-full px-2.5 py-1 font-mono text-[11px] font-semibold", r.tone)}>{r.result}</span>
                    <a href={`https://explorer.solana.com/tx/${r.sig}?cluster=devnet`} target="_blank" rel="noreferrer" title={r.sig} className="font-mono text-xs text-white/60 hover:text-white">
                      {r.sig.slice(0, 8)}… ↗
                    </a>
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-4 text-xs text-white/50">Rejected attempts were sent with skipPreflight, so they landed on-chain and failed inside the RELAY program. Open one and read the error in the logs.</p>
          </div>
        </Rise>
      </div>
    </Panel>
  );
}

// 9 ---------------------------------------------------------------- tilted mosaic
function MiniCard({ kind }: { kind: number }) {
  switch (kind % 6) {
    case 0:
      return (
        <div className="h-44 rounded-[26px] bg-navy p-4 text-white">
          <div className="text-[10px] font-bold uppercase text-sun">Allowance today</div>
          <div className="mt-1 font-display text-3xl font-bold">$80</div>
          <div className="mt-3 h-2 rounded-full bg-white/10">
            <div className="h-full w-4/5 rounded-full bg-sun" />
          </div>
        </div>
      );
    case 1:
      return (
        <div className="grid h-56 place-items-center rounded-[26px] bg-violet">
          <Face mood="happy" size={90} />
        </div>
      );
    case 2:
      return (
        <div className="h-40 rounded-[26px] bg-panel p-4 ring-1 ring-line">
          <div className="text-xs font-bold">Approve $80?</div>
          <div className="mt-1 text-[11px] text-muted">Annual license</div>
          <div className="mt-6 flex gap-1.5">
            <span className="flex-1 rounded-full bg-navy py-1.5 text-center text-[10px] font-bold text-white">Approve</span>
            <span className="flex-1 rounded-full bg-panel2 py-1.5 text-center text-[10px] font-bold">Deny</span>
          </div>
        </div>
      );
    case 3:
      return (
        <div className="h-48 rounded-[26px] bg-sun p-4">
          <div className="text-[10px] font-bold uppercase">Daily spend</div>
          <div className="mt-4 flex h-24 items-end gap-1.5">
            {[40, 70, 30, 95, 55].map((h, i) => (
              <span key={i} className={cx("flex-1 rounded-lg", i === 3 ? "bg-navy" : "bg-white/70")} style={{ height: `${h}%` }} />
            ))}
          </div>
        </div>
      );
    case 4:
      return (
        <div className="h-36 rounded-[26px] bg-coral p-4">
          <div className="text-xs font-bold">Rejected on-chain</div>
          <div className="mt-1 font-mono text-[10px]">RecipientNotApproved</div>
          <Face mood="sad" size={48} />
        </div>
      );
    default:
      return (
        <div className="h-44 rounded-[26px] bg-teal p-4">
          <div className="text-xs font-bold">Executed ✓</div>
          <div className="mt-1 font-display text-2xl font-bold">$20.00</div>
          <div className="mt-3 text-[10px]">invoice #1042</div>
        </div>
      );
  }
}

export function Mosaic() {
  const ref = useRef<HTMLDivElement>(null);
  const p = useScrollProgress(ref, 1, 0);
  return (
    <Panel className="overflow-hidden bg-panel2 py-20">
      <div ref={ref} className="relative h-[520px] sm:h-[640px]">
        <div
          className="absolute left-1/2 top-1/2 grid w-[1400px] grid-cols-6 gap-4"
          style={{ transform: `translate(-50%, -50%) rotate(-12deg) translateX(${(p - 0.5) * -160}px)` }}
          aria-hidden
        >
          {Array.from({ length: 24 }, (_, i) => (
            <MiniCard key={i} kind={i + Math.floor(i / 6)} />
          ))}
        </div>
        <div className="absolute inset-x-0 bottom-6 text-center text-xs font-semibold text-muted">Illustrations of RELAY Studio screens</div>
      </div>
    </Panel>
  );
}

// 10 ---------------------------------------------------------------- get started (yellow)
const STEPS = [
  { t: "Sign in", c: "Demo or your wallet", g: "1" },
  { t: "Get test funds", c: "Free Devnet SOL", g: "2" },
  { t: "Authorize an agent", c: "Set its rules", g: "3" },
  { t: "Watch the rules work", c: "Pay, ask, get refused", g: "4" },
];

export function GetStarted() {
  const ref = useRef<HTMLDivElement>(null);
  const p = useScrollProgress(ref, 1, 0.45);
  return (
    <Panel className="bg-sun px-4 py-24 sm:py-32">
      <div className="mx-auto max-w-6xl text-center">
        <h2 className="font-display text-[clamp(2.2rem,6vw,4.5rem)] font-bold leading-[1] tracking-[-0.045em]">Try it in two minutes</h2>
        <div className="mt-12 grid grid-cols-2 gap-8 sm:grid-cols-4">
          {STEPS.map((s) => (
            <div key={s.t} className="flex flex-col items-center">
              <span className="grid h-20 w-20 place-items-center rounded-full bg-navy font-display text-2xl font-bold text-sun">{s.g}</span>
              <span className="mt-3 font-display text-lg font-bold">{s.t}</span>
              <span className="text-sm text-navy/70">{s.c}</span>
            </div>
          ))}
        </div>
        <div ref={ref} className="mt-16 grid gap-5 text-left md:grid-cols-2">
          <div style={{ transform: `translateY(${(1 - p) * 80}px)` }}>
            <div className="flex h-full flex-col rounded-[36px] bg-panel p-8">
              <span className="w-fit rounded-full bg-violet-soft px-3 py-1 text-xs font-bold text-accent">Instant</span>
              <h3 className="mt-4 font-display text-3xl font-bold tracking-tight">Demo account</h3>
              <p className="mt-2 flex-1 text-muted">No wallet needed. A throwaway Devnet wallet is created in your browser and funded with free test SOL.</p>
              <Pill href="/signin/?demo=1" variant="violet" className="mt-6 w-fit">
                Start the demo
              </Pill>
            </div>
          </div>
          <div style={{ transform: `translateY(${(1 - p) * 140}px)` }}>
            <div className="flex h-full flex-col rounded-[36px] bg-navy p-8 text-white">
              <span className="w-fit rounded-full bg-white/10 px-3 py-1 text-xs font-bold text-sun">Bring your own</span>
              <h3 className="mt-4 font-display text-3xl font-bold tracking-tight">Your wallet</h3>
              <p className="mt-2 flex-1 text-white/70">Phantom or Solflare on Devnet. You sign a free sign-in message, then approve the setup.</p>
              <Pill href="/signin/" variant="sun" className="mt-6 w-fit">
                Connect a wallet
              </Pill>
            </div>
          </div>
        </div>
      </div>
    </Panel>
  );
}

// 11 ---------------------------------------------------------------- open source strip
export function OpenSource() {
  return (
    <Panel className="bg-panel px-4 py-16">
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-5 text-center sm:flex-row sm:text-left">
        <p className="font-display text-2xl font-bold tracking-tight sm:text-3xl">Open source · Apache-2.0</p>
        <div className="flex gap-2">
          <Pill href={GITHUB_URL} external>
            GitHub
          </Pill>
          <Pill href={DOC("docs/architecture/ARCHITECTURE.md")} external>
            Docs
          </Pill>
        </div>
      </div>
    </Panel>
  );
}

// 12 ---------------------------------------------------------------- MCP / Claude
const MCP = `{
  "mcpServers": {
    "relay": {
      "command": "npx",
      "args": ["@relay-protocol/mcp"],
      "env": {
        "RELAY_AGENT_KEYPAIR": "/path/to/agent.json",
        "RELAY_EXECUTION_ACCOUNT": "<your account>",
        "RELAY_MINT": "<mint>",
        "RELAY_RPC_URL": "https://api.devnet.solana.com"
      }
    }
  }
}`;

export function PlugIn() {
  return (
    <Panel className="bg-violet px-4 py-24 text-white sm:py-32">
      <div className="mx-auto grid max-w-6xl items-center gap-12 lg:grid-cols-2 [&>*]:min-w-0">
        <div>
          <h2 className="font-display text-[clamp(2.2rem,5.5vw,4.2rem)] font-bold leading-[1] tracking-[-0.045em]">Plug it into Claude</h2>
          <p className="mt-5 max-w-md text-lg text-white/85">The RELAY MCP server gives an AI agent tools to check its budget, pay and ask for approval. It only ever holds the agent&apos;s key.</p>
          <div className="mt-8">
            <Pill href={DOC("packages/mcp/README.md")} external>
              MCP server docs
            </Pill>
          </div>
        </div>
        <Rise>
          <div className="rounded-[36px] bg-navy p-3 shadow-[0_40px_80px_-30px_rgba(18,19,28,0.6)]">
            <div className="flex items-center gap-1.5 px-3 py-2">
              <span className="h-3 w-3 rounded-full bg-coral" />
              <span className="h-3 w-3 rounded-full bg-sun" />
              <span className="h-3 w-3 rounded-full bg-teal" />
              <span className="ml-3 text-xs text-white/50">claude_desktop_config.json</span>
            </div>
            <pre className="overflow-x-auto rounded-[26px] bg-black/30 p-5 font-mono text-[12px] leading-relaxed text-white/90 sm:text-[13px]">{MCP}</pre>
          </div>
        </Rise>
      </div>
    </Panel>
  );
}

// 13 ---------------------------------------------------------------- footer
export function Footer() {
  return (
    <Panel className="bg-navy px-4 pb-10 pt-24 text-white sm:pt-32">
      <div className="mx-auto max-w-6xl text-center">
        <Mascot size={96} tone="light" className="mx-auto float" />
        <h2 className="mt-6 font-display text-[clamp(2.6rem,8vw,6rem)] font-bold leading-[0.95] tracking-[-0.05em]">Build on RELAY</h2>
        <p className="mx-auto mt-5 max-w-lg text-white/70">An open protocol for agent spending rules on Solana. SDKs, an MCP server and a CLI, all Apache-2.0.</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Pill href="/signin/?demo=1" variant="violet">
            Try the demo
          </Pill>
          <Pill href={GITHUB_URL} external variant="light">
            View on GitHub
          </Pill>
        </div>
      </div>
      <div className="mx-auto mt-24 flex max-w-6xl flex-col items-center justify-between gap-4 border-t border-white/10 pt-6 text-sm text-white/60 sm:flex-row">
        <Wordmark tone="light" />
        <div className="flex flex-wrap justify-center gap-x-5 gap-y-2">
          <Link href="/explore/" className="hover:text-white">
            Live demo account
          </Link>
          <a href={GITHUB_URL} target="_blank" rel="noreferrer" className="hover:text-white">
            GitHub
          </a>
          <a href={DOC("docs/devnet-proof.md")} target="_blank" rel="noreferrer" className="hover:text-white">
            Devnet proof
          </a>
          <a href={DOC("SECURITY.md")} target="_blank" rel="noreferrer" className="hover:text-white">
            Security
          </a>
        </div>
        <span className="text-xs">Devnet only · Not audited · Apache-2.0</span>
      </div>
    </Panel>
  );
}
