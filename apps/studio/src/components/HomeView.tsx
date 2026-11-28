"use client";

import Link from "next/link";
import { currentWindow, explorerAddress, isExpired, remainingAllowance } from "@relay-protocol/sdk";
import { AccountData } from "@/lib/relay";
import { fmtAmount, fmtRelative, nowSec, shortAddr } from "@/lib/format";
import { Mascot } from "./brand";
import { cx, OutcomeBadge } from "./ui";

/** Account home: balance, today's allowance, pending approvals, latest activity. Read-only. */
export function HomeView({ data, base = "/app" }: { data: AccountData; base?: string }) {
  const now = nowSec();
  const vault = data.vaults[0];
  const dec = vault?.decimals;
  const agents = data.agents;
  const active = agents.filter((a) => a.status === "active" && !isExpired(a.expiresAt, now));
  const agentLabel = new Map(agents.map((a) => [a.address.toBase58(), a.label || shortAddr(a.agent)]));
  const pending = data.requests.filter((r) => r.expiresAt > now);
  const policy = data.policies.find((p) => active.some((a) => a.address.equals(p.agentAuthorization))) ?? data.policies[0];
  const pol = policy
    ? (() => {
        const st = { windowStart: policy.windowStart, spentInWindow: policy.spentInWindow };
        const spent = currentWindow(st, now).spentInWindow;
        const rem = remainingAllowance({ maxPerTx: policy.maxPerTx, dailyLimit: policy.dailyLimit }, st, now);
        const pct = policy.dailyLimit > 0n ? Number((spent * 100n) / policy.dailyLimit) : 0;
        return { spent, rem, pct: Math.min(100, pct), daily: policy.dailyLimit, max: policy.maxPerTx, approval: policy.approvalLimit, d: policy.decimals };
      })()
    : null;
  const ring = pol ? 2 * Math.PI * 52 : 0;

  return (
    <div className="space-y-5">
      {data.account.status === "suspended" && (
        <div className="rounded-[24px] bg-bad px-5 py-4 text-sm font-medium text-white">
          This account is frozen (suspended). All agent payments are blocked until the owner reactivates it in Settings.
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-[1.35fr_1fr]">
        {/* balance */}
        <section className="relative overflow-hidden rounded-[36px] bg-navy p-7 text-white sm:p-8">
          <div className="text-xs font-semibold uppercase tracking-wider text-sun">Vault balance · Devnet</div>
          <div className="mt-2 font-display text-[clamp(2.75rem,8vw,4.5rem)] font-bold leading-none tracking-[-0.04em] tabular-nums">
            {vault ? `$${fmtAmount(vault.balance, dec)}` : "—"}
          </div>
          <div className="mt-2 text-sm text-white/60">
            {vault ? (
              <>
                dUSDC test dollars · mint <span className="font-mono">{shortAddr(vault.mint)}</span>
              </>
            ) : (
              "No vault registered yet"
            )}
          </div>
          <div className="mt-7 grid grid-cols-3 gap-2 text-sm">
            <Mini label="Active agents" value={`${active.length}`} />
            <Mini label="Paid by agents" value={vault ? `$${fmtAmount(vault.totalExecuted, dec)}` : "—"} />
            <Mini label="Records" value={`${data.records.length}`} />
          </div>
          <a href={explorerAddress(data.account.address)} target="_blank" rel="noreferrer" className="mt-6 inline-block font-mono text-xs text-white/50 hover:text-white">
            {shortAddr(data.account.address.toBase58(), 6)} on Explorer ↗
          </a>
          <Mascot size={110} tone="light" className="pointer-events-none absolute -bottom-3 -right-3 opacity-90" mood="happy" />
        </section>

        {/* allowance */}
        <section className="rounded-[36px] bg-violet p-7 text-white sm:p-8">
          <div className="text-xs font-semibold uppercase tracking-wider text-white/75">Agent allowance today</div>
          {pol ? (
            <div className="mt-4 flex items-center gap-6">
              <svg width="132" height="132" viewBox="0 0 132 132" className="shrink-0" aria-hidden>
                <circle cx="66" cy="66" r="52" stroke="rgba(255,255,255,0.18)" strokeWidth="14" fill="none" />
                <circle
                  cx="66"
                  cy="66"
                  r="52"
                  stroke="#ffd60a"
                  strokeWidth="14"
                  fill="none"
                  strokeLinecap="round"
                  strokeDasharray={ring}
                  strokeDashoffset={ring * (1 - pol.pct / 100)}
                  transform="rotate(-90 66 66)"
                />
                <text x="66" y="62" textAnchor="middle" className="fill-white font-display" fontSize="22" fontWeight="700">
                  ${fmtAmount(pol.rem, pol.d)}
                </text>
                <text x="66" y="82" textAnchor="middle" fill="rgba(255,255,255,0.7)" fontSize="11">
                  left now
                </text>
              </svg>
              <dl className="space-y-1.5 text-sm">
                <Row k="Spent today" v={`$${fmtAmount(pol.spent, pol.d)} of $${fmtAmount(pol.daily, pol.d)}`} />
                <Row k="Per payment" v={`up to $${fmtAmount(pol.max, pol.d)}`} />
                <Row k="Owner approval" v={pol.approval === 0n ? "off" : `up to $${fmtAmount(pol.approval, pol.d)}`} />
              </dl>
            </div>
          ) : (
            <p className="mt-4 text-white/80">No spending policy yet: agents can&apos;t spend anything (deny by default).</p>
          )}
        </section>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1fr_1.35fr]">
        {/* approvals */}
        <section className={cx("rounded-[36px] p-7", pending.length ? "bg-sun" : "bg-panel ring-1 ring-line")}>
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl font-bold tracking-tight">Waiting for you</h2>
            <Link href={`${base}/approvals/`} className="text-sm font-semibold underline-offset-4 hover:underline">
              All →
            </Link>
          </div>
          {pending.length === 0 ? (
            <p className="mt-3 text-sm text-muted">No approval requests. When an agent wants to spend over its limit, it shows up here.</p>
          ) : (
            <ul className="mt-4 space-y-2">
              {pending.slice(0, 3).map((r) => (
                <li key={r.address.toBase58()} className="flex items-center justify-between gap-3 rounded-2xl bg-white/70 px-4 py-3">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold">{r.purpose || "No purpose"}</div>
                    <div className="text-xs text-muted">{agentLabel.get(r.agentAuthorization.toBase58()) ?? shortAddr(r.agent)} · expires {fmtRelative(r.expiresAt)}</div>
                  </div>
                  <span className="font-display text-lg font-bold tabular-nums">${fmtAmount(r.amount, data.decimals.get(r.mint.toBase58()))}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* activity */}
        <section className="rounded-[36px] bg-panel p-7 ring-1 ring-line">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl font-bold tracking-tight">Latest activity</h2>
            <Link href={`${base}/activity/`} className="text-sm font-semibold text-accent underline-offset-4 hover:underline">
              All →
            </Link>
          </div>
          {data.records.length === 0 ? (
            <p className="mt-3 text-sm text-muted">No on-chain payments yet. Try the Agent tab.</p>
          ) : (
            <ul className="mt-3 divide-y divide-line">
              {data.records.slice(0, 5).map((r) => (
                <li key={r.address.toBase58()} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold">{r.purpose || "No purpose"}</div>
                    <div className="text-xs text-muted">
                      {agentLabel.get(r.agentAuthorization.toBase58()) ?? shortAddr(r.agent)} → {shortAddr(r.recipientOwner)} · {fmtRelative(r.timestamp)}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-semibold tabular-nums">${fmtAmount(r.amount, data.decimals.get(r.mint.toBase58()))}</span>
                    <OutcomeBadge outcome={r.outcome} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      <p className="text-xs text-faint">All figures are read live from Solana Devnet. Amounts are dUSDC test dollars with no real value.</p>
    </div>
  );
}

function Mini({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-white/[0.06] px-3 py-2.5">
      <div className="text-[11px] text-white/50">{label}</div>
      <div className="font-semibold tabular-nums">{value}</div>
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <dt className="text-[11px] uppercase tracking-wide text-white/60">{k}</dt>
      <dd className="font-semibold">{v}</dd>
    </div>
  );
}
