"use client";

import { useEffect, useRef, useState } from "react";
import { GITHUB_URL } from "@/lib/constants";
import { useCountUp, useInView, useReducedMotion, useScrollProgress } from "@/lib/motion";
import { Mascot, Pill } from "../brand";
import { cx } from "../ui";
import { Face, IconBolt, IconCalendar, IconCap, IconHand, IconPeople, Rise, ScrollWords, WordReveal } from "./parts";

export const DOC = (p: string) => `${GITHUB_URL}/blob/main/${p}`;

/** Panel that slides over the previous one with large rounded top corners. */
export function Panel({ children, className, sticky, id }: { children: React.ReactNode; className: string; sticky?: boolean; id?: string }) {
  return (
    <section id={id} className={cx("relative -mt-10 rounded-t-[40px] first:mt-0", sticky && "md:sticky md:top-0", className)}>
      {children}
    </section>
  );
}

// 1 ---------------------------------------------------------------- hero
export function Hero() {
  return (
    <section className="sticky top-0 flex min-h-[100svh] flex-col items-center justify-center bg-violet px-4 pb-24 pt-24 text-center text-white">
      <Mascot size={150} className="float" />
      <h1 className="mt-6 max-w-4xl font-display text-[clamp(2.6rem,8.5vw,6.2rem)] font-bold leading-[0.98] tracking-[-0.045em]">
        <WordReveal text="Give your AI a budget." />
        <br />
        <WordReveal text="Not your keys." delay={500} />
      </h1>
      <p className="rise mt-6 max-w-xl text-[17px] leading-relaxed text-white/85 sm:text-lg">Spending rules for AI agents, enforced by a Solana program.</p>
      <div className="rise mt-8 flex flex-wrap items-center justify-center gap-3">
        <Pill href="/signin/">Sign in</Pill>
        <Pill href="/signin/?demo=1" variant="light">
          Try the demo
        </Pill>
      </div>
      <p className="mt-5 text-xs text-white/70">Solana Devnet · Not audited · Free test money only</p>
    </section>
  );
}

// 2 ---------------------------------------------------------------- stats
function Stat({ n, label, sub }: { n: number; label: string; sub: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const seen = useInView(ref);
  const v = useCountUp(n, seen);
  return (
    <div ref={ref} className="text-center">
      <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-sun">{label}</div>
      <div className="mt-2 font-display text-[clamp(4.5rem,13vw,9rem)] font-bold leading-none tracking-[-0.05em] tabular-nums">{v}</div>
      <div className="mx-auto mt-2 max-w-[16rem] text-sm text-white/60">{sub}</div>
    </div>
  );
}

export function Stats() {
  return (
    <Panel className="bg-navy px-4 py-24 text-white sm:py-32">
      <div className="mx-auto grid max-w-6xl gap-14 md:grid-cols-3 md:gap-6">
        <Stat n={54} label="Program tests" sub="LiteSVM tests run against the compiled RELAY program in CI." />
        <Stat n={4} label="Rejections proven" sub="Kinds of payment the program refused, live on Devnet, links below." />
        <Stat n={0} label="Keys handed over" sub="Agents sign with their own key. Your wallet key never leaves you." />
      </div>
    </Panel>
  );
}

// 3 ---------------------------------------------------------------- rules row
const RULES = [
  { icon: <IconCap />, title: "Per-payment limit", tag: "$50 max", body: "No single payment above the cap." },
  { icon: <IconCalendar />, title: "Daily budget", tag: "24h window", body: "A rolling daily total per agent." },
  { icon: <IconPeople />, title: "Approved recipients", tag: "allowlist", body: "Only wallets you approved can be paid.", big: true },
  { icon: <IconHand />, title: "Owner approval", tag: "ask first", body: "Bigger payments wait for your yes." },
  { icon: <IconBolt />, title: "Circuit breaker", tag: "freeze", body: "All agents overspend? The account locks." },
];

export function Rules() {
  return (
    <Panel className="bg-cream px-4 py-24 sm:py-32">
      <div className="mx-auto max-w-6xl">
        <ScrollWords text="You set the rules once. The program enforces them on every payment." className="mx-auto max-w-4xl text-center font-display text-[clamp(2rem,5.4vw,4rem)] font-bold leading-[1.02] tracking-[-0.04em]" />
        <div className="mt-16 grid grid-cols-1 items-end gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {RULES.map((r, i) => (
            <Rise key={r.title} delay={i * 80} className={cx(r.big && "lg:-translate-y-0")}>
              <div className={cx("rounded-[32px] border-2 border-navy bg-panel p-6", r.big ? "lg:pb-14 lg:pt-10" : "")}>
                <div className="text-navy">{r.icon}</div>
                <span className="mt-5 inline-block rounded-full bg-navy px-3 py-1 text-[11px] font-bold text-white">{r.tag}</span>
                <h3 className="mt-3 font-display text-[22px] font-bold leading-tight tracking-tight">{r.title}</h3>
                <p className="mt-1.5 text-sm text-muted">{r.body}</p>
              </div>
            </Rise>
          ))}
        </div>
      </div>
    </Panel>
  );
}

// 4 ---------------------------------------------------------------- agent carousel
const AGENTS = [
  { name: "Bookkeeper", color: "bg-teal", mood: "calm" as const, rules: ["$50 / payment", "$100 / day", "2 recipients"] },
  { name: "Shopping", color: "bg-coral", mood: "happy" as const, rules: ["$30 / payment", "$60 / day", "approval to $200"] },
  { name: "Payroll", color: "bg-sun", mood: "calm" as const, rules: ["$500 / payment", "$2,000 / day", "8 recipients"] },
  { name: "Trading bot", color: "bg-violet", mood: "wow" as const, rules: ["$100 / payment", "$300 / day", "circuit breaker $500"] },
  { name: "Research", color: "bg-[#5fa8ff]", mood: "happy" as const, rules: ["$5 / payment", "$20 / day", "expires in 7 days"] },
];

export function Carousel() {
  const [active, setActive] = useState(2);
  const reduced = useReducedMotion();
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (reduced || paused) return;
    const t = setInterval(() => setActive((a) => (a + 1) % AGENTS.length), 2800);
    return () => clearInterval(t);
  }, [reduced, paused]);
  const a = AGENTS[active];
  return (
    <Panel className="bg-panel px-4 py-24 sm:py-32">
      <div className="mx-auto max-w-6xl text-center">
        <ScrollWords text="One account, many agents, each with its own budget" className="mx-auto max-w-3xl font-display text-[clamp(2rem,5vw,3.6rem)] font-bold leading-[1.03] tracking-[-0.04em]" />
        <div className="no-scrollbar mt-14 flex snap-x items-end justify-start gap-4 overflow-x-auto px-2 pb-4 sm:justify-center" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
          {AGENTS.map((ag, i) => (
            <button
              key={ag.name}
              onClick={() => setActive(i)}
              aria-pressed={i === active}
              className={cx(
                "grid shrink-0 snap-center place-items-center rounded-[28px] transition-all duration-500",
                i === active ? `${ag.color} h-48 w-48 sm:h-56 sm:w-56` : "h-36 w-36 bg-panel2 sm:h-40 sm:w-40",
              )}
            >
              <span className="flex flex-col items-center">
                <Face mood={ag.mood} size={i === active ? 92 : 64} />
                <span className="mt-1 font-display text-base font-bold">{ag.name}</span>
              </span>
            </button>
          ))}
        </div>
        <div className="mx-auto mt-6 inline-flex flex-wrap items-center justify-center gap-2 rounded-full bg-navy p-2 text-white">
          {a.rules.map((r) => (
            <span key={r} className="rounded-full bg-white/10 px-3.5 py-1.5 text-[13px] font-semibold">
              {r}
            </span>
          ))}
        </div>
        <p className="mt-3 text-xs text-faint">Example rule sets. You choose your own.</p>
      </div>
    </Panel>
  );
}

// 5 ---------------------------------------------------------------- built for agents
const TOOLS = [
  { label: "MCP", caption: "Claude & any MCP client", href: DOC("packages/mcp/README.md"), glyph: "M" },
  { label: "TypeScript", caption: "@relay-protocol/sdk", href: DOC("docs/sdk/README.md"), glyph: "TS" },
  { label: "Python", caption: "relay_protocol", href: DOC("packages/python/README.md"), glyph: "Py" },
  { label: "CLI", caption: "relay execute …", href: DOC("cli/README.md"), glyph: ">_" },
];

export function BuiltFor() {
  return (
    <Panel className="bg-navy px-4 py-24 text-white sm:py-32">
      <div className="mx-auto max-w-5xl text-center">
        <ScrollWords text="Built for agents, wherever they run" from="text-white/20" to="text-white" className="font-display text-[clamp(2rem,5vw,3.6rem)] font-bold leading-[1.03] tracking-[-0.04em]" />
        <div className="mt-14 grid grid-cols-2 gap-8 sm:grid-cols-4">
          {TOOLS.map((t) => (
            <a key={t.label} href={t.href} target="_blank" rel="noreferrer" className="group flex flex-col items-center">
              <span className="grid h-24 w-24 place-items-center rounded-full bg-white font-display text-2xl font-bold text-navy transition group-hover:scale-105 group-hover:bg-sun sm:h-28 sm:w-28">{t.glyph}</span>
              <span className="mt-4 font-display text-lg font-bold">{t.label}</span>
              <span className="text-xs text-white/60">{t.caption}</span>
            </a>
          ))}
        </div>
      </div>
    </Panel>
  );
}

// 6 ---------------------------------------------------------------- fanned verdict cards
const VERDICTS = [
  { title: "Executed", sub: "Supplier · $20", color: "bg-teal", mood: "happy" as const, rot: -14, x: -58 },
  { title: "Needs your approval", sub: "Annual license · $80", color: "bg-violet text-white", mood: "wow" as const, rot: 0, x: 0 },
  { title: "Rejected on-chain", sub: "Stranger · $5", color: "bg-coral", mood: "sad" as const, rot: 14, x: 58 },
];

export function Verdicts() {
  const ref = useRef<HTMLDivElement>(null);
  const p = useScrollProgress(ref, 1, 0.35);
  return (
    <Panel className="bg-cream px-4 py-24 sm:py-32">
      <div className="mx-auto max-w-6xl text-center">
        <ScrollWords text="Every payment gets a verdict" className="font-display text-[clamp(2rem,5vw,3.6rem)] font-bold leading-[1.03] tracking-[-0.04em]" />
        <p className="mx-auto mt-4 max-w-xl text-muted">Within the rules it goes through. Over a limit it waits for you. Anything else the Solana program refuses, and the refusal is public.</p>
        <div ref={ref} className="relative mx-auto mt-16 h-[380px] max-w-3xl sm:h-[440px]">
          {VERDICTS.map((v, i) => (
            <div
              key={v.title}
              className={cx("absolute left-1/2 top-0 flex h-[340px] w-[190px] flex-col items-center justify-between rounded-[36px] p-5 shadow-xl sm:h-[400px] sm:w-[230px]", v.color)}
              style={{
                transform: `translateX(calc(-50% + ${v.x * p}%)) translateY(${(1 - p) * 60 + (i === 1 ? 0 : 24 * p)}px) rotate(${v.rot * p}deg)`,
                zIndex: i === 1 ? 2 : 1,
              }}
            >
              <span className="mt-3 h-1.5 w-14 rounded-full bg-black/15" />
              <Face mood={v.mood} size={110} ink={v.color.includes("text-white") ? "#12131c" : "#12131c"} />
              <div className="w-full rounded-[22px] bg-white/85 px-4 py-3 text-left text-navy">
                <div className="font-display text-[17px] font-bold leading-tight">{v.title}</div>
                <div className="text-xs text-muted">{v.sub}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </Panel>
  );
}

// 7 ---------------------------------------------------------------- big statement
export function Statement() {
  return (
    <Panel className="bg-panel px-4 py-24 sm:py-36">
      <p className="mx-auto max-w-5xl font-display text-[clamp(2.2rem,6.4vw,5.4rem)] font-bold leading-[1.08] tracking-[-0.045em]">
        RELAY turns a{" "}
        <span className="inline-block -rotate-3 rounded-full bg-violet px-5 py-0.5 text-white">private key</span> you&apos;d never share into a{" "}
        <span className="inline-flex -rotate-2 items-center gap-2 rounded-full bg-sun py-0.5 pl-1.5 pr-5 align-middle">
          <span className="grid h-[0.9em] w-[0.9em] place-items-center rounded-full bg-navy">
            <Face size={40} ink="#ffd60a" />
          </span>
          budget
        </span>{" "}
        your agent can&apos;t break.
      </p>
    </Panel>
  );
}
