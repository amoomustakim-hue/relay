"use client";

import Link from "next/link";
import { isExpired } from "@relay-protocol/sdk";
import { AccountGate, DataFootnote } from "@/components/AccountGate";
import { Addr, Badge, Card, Empty, Notice, OutcomeBadge, PageHeader, Stat } from "@/components/ui";
import { fmtAmount, fmtRelative, nowSec, shortAddr } from "@/lib/format";

export default function OverviewPage() {
  return (
    <>
      <PageHeader title="Overview" subtitle="State of the selected Execution Account, read live from Solana Devnet." />
      <AccountGate>
        {(d) => {
          const now = nowSec();
          const activeAgents = d.agents.filter((a) => a.status === "active" && !isExpired(a.expiresAt, now));
          const pending = d.requests.filter((r) => r.expiresAt > now);
          const agentLabel = new Map(d.agents.map((a) => [a.address.toBase58(), a.label || shortAddr(a.agent)]));
          const single = d.vaults.length === 1 ? d.vaults[0] : null;
          return (
            <div className="space-y-6">
              {d.account.status === "suspended" && (
                <Notice tone="bad">
                  This account is <strong>suspended</strong>: all agent execution is blocked until the owner reactivates it.
                </Notice>
              )}

              <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
                <Stat
                  label="Vault balance"
                  value={single ? fmtAmount(single.balance, single.decimals) : d.vaults.length === 0 ? "—" : `${d.vaults.length} mints`}
                  sub={single ? <span className="font-mono">mint {shortAddr(single.mint)}</span> : d.vaults.length === 0 ? "no vaults registered" : "see vaults below"}
                />
                <Stat label="Active agents" value={activeAgents.length} sub={`${d.agents.length} authorized total`} />
                <Stat
                  label="Total executed"
                  value={single ? fmtAmount(single.totalExecuted, single.decimals) : d.vaults.length === 0 ? "—" : `${d.vaults.length} mints`}
                  sub="agent transfers, lifetime"
                />
                <Stat label="On-chain records" value={d.records.length} sub="TransactionRecord accounts" />
                <Stat label="Pending requests" value={pending.length} sub={d.requests.length > pending.length ? `${d.requests.length - pending.length} expired, awaiting cleanup` : "awaiting owner"} />
              </div>

              <div className="grid gap-6 lg:grid-cols-5">
                <Card title="Vaults" className="lg:col-span-2" pad={d.vaults.length === 0}>
                  {d.vaults.length === 0 ? (
                    <Empty title="No vaults">The owner registers a mint to create a vault.</Empty>
                  ) : (
                    <ul className="divide-y divide-line">
                      {d.vaults.map((v) => (
                        <li key={v.address.toBase58()} className="px-4 py-3">
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="font-mono text-lg tabular-nums">{fmtAmount(v.balance, v.decimals)}</span>
                            {v.breakerLimit > 0n ? <Badge tone="warn">breaker {fmtAmount(v.breakerLimit, v.decimals)}</Badge> : <Badge>no breaker</Badge>}
                          </div>
                          <div className="mt-1 text-xs text-muted">
                            Mint <Addr value={v.mint} short /> · {v.decimals} decimals
                          </div>
                          <div className="mt-1 grid grid-cols-3 gap-2 text-xs text-muted">
                            <span>in {fmtAmount(v.totalDeposited, v.decimals)}</span>
                            <span>out {fmtAmount(v.totalWithdrawn, v.decimals)}</span>
                            <span>exec {fmtAmount(v.totalExecuted, v.decimals)}</span>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </Card>

                <Card
                  title="Latest activity"
                  className="lg:col-span-3"
                  pad={d.records.length === 0}
                  actions={
                    <Link href="/transactions/" className="text-xs text-accent hover:underline">
                      All transactions →
                    </Link>
                  }
                >
                  {d.records.length === 0 ? (
                    <Empty title="No on-chain records yet">Records appear when an agent executes or the owner approves a request.</Empty>
                  ) : (
                    <ul className="divide-y divide-line">
                      {d.records.slice(0, 6).map((r) => (
                        <li key={r.address.toBase58()} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2.5">
                          <div className="min-w-0">
                            <div className="truncate text-sm">{r.purpose || <span className="text-faint">no purpose</span>}</div>
                            <div className="text-xs text-muted">
                              {agentLabel.get(r.agentAuthorization.toBase58()) ?? shortAddr(r.agent)} → <span className="font-mono">{shortAddr(r.recipientOwner)}</span> · {fmtRelative(r.timestamp)}
                            </div>
                          </div>
                          <div className="flex items-center gap-3">
                            <span className="font-mono tabular-nums">{fmtAmount(r.amount, d.decimals.get(r.mint.toBase58()))}</span>
                            <OutcomeBadge outcome={r.outcome} />
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </Card>
              </div>

              <Card title="Account">
                <div className="grid gap-3 text-sm sm:grid-cols-2">
                  <div>
                    <div className="text-xs uppercase tracking-wide text-faint">Execution Account</div>
                    <Addr value={d.account.address} />
                  </div>
                  <div>
                    <div className="text-xs uppercase tracking-wide text-faint">Owner</div>
                    <Addr value={d.account.owner} />
                  </div>
                </div>
              </Card>
              <DataFootnote data={d} />
            </div>
          );
        }}
      </AccountGate>
    </>
  );
}
