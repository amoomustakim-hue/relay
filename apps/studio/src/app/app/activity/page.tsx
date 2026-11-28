"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { RecordInfo } from "@relay-protocol/sdk";
import { AccountGate, DataFootnote } from "@/components/AccountGate";
import { Addr, Badge, Card, Drawer, Empty, KV, Notice, OutcomeBadge, PageHeader, Spinner } from "@/components/ui";
import { AccountData } from "@/lib/relay";
import { useSettings } from "@/lib/settings";
import { useRuntimeAttempts } from "@/lib/runtime";
import { fmtAmount, fmtRelative, fmtTime, OUTCOME_LABEL, shortAddr } from "@/lib/format";

const FILTERS = ["all", "executed", "approved_by_owner", "blocked_by_breaker"] as const;

export default function TransactionsPage() {
  return (
    <>
      <PageHeader title="Activity" subtitle="Every payment the RELAY program executed for this account, recorded on-chain. Newest first." />
      <AccountGate>{(d) => <TransactionsView data={d} />}</AccountGate>
    </>
  );
}

function TransactionsView({ data }: { data: AccountData }) {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("all");
  const [open, setOpen] = useState<RecordInfo | null>(null);
  const agents = useMemo(() => new Map(data.agents.map((a) => [a.address.toBase58(), a])), [data.agents]);
  const rows = filter === "all" ? data.records : data.records.filter((r) => r.outcome === filter);
  const label = (r: RecordInfo) => agents.get(r.agentAuthorization.toBase58())?.label || shortAddr(r.agent);

  return (
    <div className="space-y-4">
      <Notice>
        Only <strong>successful</strong> program executions are stored on-chain. Attempts the program rejected (limits exceeded, unapproved recipient, suspended account…) are reverted by
        Solana and leave no record; they will appear here once the RELAY Runtime indexer is connected.
      </Notice>

      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter by outcome">
        {FILTERS.map((f) => {
          const n = f === "all" ? data.records.length : data.records.filter((r) => r.outcome === f).length;
          return (
            <button
              key={f}
              role="tab"
              aria-selected={filter === f}
              onClick={() => setFilter(f)}
              className={`rounded-md border px-2.5 py-1 text-xs ${filter === f ? "border-line2 bg-panel2 text-fg" : "border-transparent text-muted hover:text-fg"}`}
            >
              {f === "all" ? "All" : OUTCOME_LABEL[f]} <span className="ml-1 font-mono text-faint">{n}</span>
            </button>
          );
        })}
      </div>

      <Card pad={false}>
        {rows.length === 0 ? (
          <div className="p-4">
            <Empty title={data.records.length === 0 ? "No on-chain records yet" : "No records with this outcome"} />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-sm">
              <thead>
                <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-faint">
                  <th className="px-4 py-2 font-medium">Time</th>
                  <th className="px-4 py-2 font-medium">Agent</th>
                  <th className="px-4 py-2 text-right font-medium">Amount</th>
                  <th className="px-4 py-2 font-medium">Recipient</th>
                  <th className="px-4 py-2 font-medium">Purpose</th>
                  <th className="px-4 py-2 font-medium">Outcome</th>
                  <th className="px-4 py-2 font-medium">Record</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((r) => (
                  <tr key={r.address.toBase58()} className="cursor-pointer hover:bg-panel2/60" onClick={() => setOpen(r)}>
                    <td className="whitespace-nowrap px-4 py-2.5">
                      <div className="text-fg">{fmtRelative(r.timestamp)}</div>
                      <div className="font-mono text-[11px] text-faint">{fmtTime(r.timestamp)}</div>
                    </td>
                    <td className="px-4 py-2.5">{label(r)}</td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right font-mono tabular-nums">{fmtAmount(r.amount, data.decimals.get(r.mint.toBase58()))}</td>
                    <td className="px-4 py-2.5 font-mono text-[12.5px]">{shortAddr(r.recipientOwner)}</td>
                    <td className="max-w-[260px] truncate px-4 py-2.5" title={r.purpose}>
                      {r.purpose || <span className="text-faint">—</span>}
                    </td>
                    <td className="px-4 py-2.5">
                      <OutcomeBadge outcome={r.outcome} />
                    </td>
                    <td className="px-4 py-2.5" onClick={(e) => e.stopPropagation()}>
                      <Addr value={r.address} short />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <RuntimePanel address={data.account.address.toBase58()} />
      <DataFootnote data={data} />

      <Drawer open={!!open} onClose={() => setOpen(null)} title="Transaction record">
        {open && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-mono text-2xl tabular-nums">{fmtAmount(open.amount, data.decimals.get(open.mint.toBase58()))}</span>
              <OutcomeBadge outcome={open.outcome} />
            </div>
            {open.outcome === "blocked_by_breaker" && (
              <Notice tone="warn">The circuit breaker tripped: no tokens moved, the nonce was consumed and the account was suspended.</Notice>
            )}
            <div>
              <div className="text-xs uppercase tracking-wide text-faint">Purpose</div>
              <p className="mt-1">{open.purpose || <span className="text-faint">none</span>}</p>
            </div>
            <KV
              rows={[
                ["Time", <span key="t" className="font-mono text-xs">{fmtTime(open.timestamp)}</span>],
                ["Slot", <span key="s" className="font-mono">{open.slot.toString()}</span>],
                ["Agent", <span key="a" className="flex flex-wrap items-center gap-2">{agents.get(open.agentAuthorization.toBase58())?.label && <span>{agents.get(open.agentAuthorization.toBase58())!.label}</span>}<Addr value={open.agent} /></span>],
                ["Authorization", <Addr key="au" value={open.agentAuthorization} />],
                ["Recipient (owner)", <Addr key="r" value={open.recipientOwner} />],
                ["Destination token acct", <Addr key="d" value={open.destination} />],
                ["Mint", <Addr key="m" value={open.mint} />],
                ["Target program", <Addr key="p" value={open.targetProgram} />],
                ["Nonce", <span key="n" className="font-mono">{open.nonce.toString()}</span>],
                ["Request id", <span key="q" className="break-all font-mono text-xs">{open.requestId}</span>],
                ["Intent hash", open.intentHash ? <span key="i" className="break-all font-mono text-xs">{open.intentHash}</span> : <span key="i" className="text-faint">none</span>],
                ["Record account", <Addr key="rec" value={open.address} />],
              ]}
            />
            <p className="text-xs text-faint">
              The record account address is shown; the Solana Explorer page for it lists the transaction that created it. Signatures are not stored in the record itself.
            </p>
          </div>
        )}
      </Drawer>
    </div>
  );
}

function RuntimePanel({ address }: { address: string }) {
  const { runtimeUrl } = useSettings();
  const state = useRuntimeAttempts(runtimeUrl, address);
  return (
    <Card title="Rejected attempts (RELAY Runtime)">
      {state.status === "disabled" ? (
        <p className="text-sm text-muted">
          No runtime connected. Set a RELAY Runtime API URL in{" "}
          <Link href="/app/settings/" className="text-accent hover:underline">
            Settings
          </Link>{" "}
          to show indexed rejections alongside on-chain records.
        </p>
      ) : state.status === "loading" ? (
        <div className="flex items-center gap-2 text-sm text-muted">
          <Spinner /> Querying {runtimeUrl}…
        </div>
      ) : state.status === "error" ? (
        <Notice tone="warn">
          Runtime at <span className="font-mono">{runtimeUrl}</span> did not respond as expected ({state.message}).
        </Notice>
      ) : state.attempts.length === 0 ? (
        <Empty title="The runtime reports no attempts for this account" />
      ) : (
        <ul className="divide-y divide-line text-sm">
          {state.attempts.map((a) => (
            <li key={a.signature} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <a href={a.explorerUrl} target="_blank" rel="noreferrer" className="font-mono text-xs hover:underline">
                {shortAddr(a.signature, 8)}
              </a>
              <span className="text-muted">{a.instruction ?? "unknown"}</span>
              <span className="text-muted">{a.error ?? a.status}</span>
              <Badge tone={a.status === "rejected" ? "bad" : "neutral"}>{a.status}</Badge>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
