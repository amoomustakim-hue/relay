"use client";

import { useState } from "react";
import { isExpired, RequestInfo } from "@relay-protocol/sdk";
import { AccountGate, DataFootnote } from "@/components/AccountGate";
import { ActionModal } from "@/components/ActionModal";
import { Addr, Badge, Button, Card, Empty, KV, Notice, PageHeader, useNow } from "@/components/ui";
import { AccountData, useRelay } from "@/lib/relay";
import { useTx } from "@/lib/tx";
import { fmtAmount, fmtCountdown, fmtTime, shortAddr } from "@/lib/format";

export default function RequestsPage() {
  return (
    <>
      <PageHeader title="Approvals" subtitle="When an agent wants to spend over its limit (but within its approval limit), it asks here. Nothing moves until you approve." />
      <AccountGate>{(d) => <RequestsView data={d} />}</AccountGate>
    </>
  );
}

function RequestsView({ data }: { data: AccountData }) {
  const { role } = useRelay();
  const nowMs = useNow();
  const now = BigInt(Math.floor(nowMs / 1000));
  const [modal, setModal] = useState<{ kind: "approve" | "deny"; req: RequestInfo } | null>(null);
  const agents = new Map(data.agents.map((a) => [a.address.toBase58(), a]));

  return (
    <div className="space-y-4">
      {!role.isOwner && !role.isGuardian && data.requests.length > 0 && <Notice>Read-only. The owner approves or denies; the guardian may deny.</Notice>}
      {data.requests.length === 0 ? (
        <Empty title="No pending requests">When an agent calls request_transfer for an amount above its max-per-tx, the request appears here until approved, denied or expired.</Empty>
      ) : (
        data.requests.map((r) => {
          const agent = agents.get(r.agentAuthorization.toBase58());
          const decimals = data.decimals.get(r.mint.toBase58());
          const expired = r.expiresAt <= now;
          let blocker: string | null = null;
          if (expired) blocker = "Request expired";
          else if (data.account.status !== "active") blocker = "Account is suspended";
          else if (!agent || agent.status !== "active") blocker = "Agent is revoked";
          else if (isExpired(agent.expiresAt, now)) blocker = "Agent authorization expired";
          else if (!agent.approvedRecipients.some((x) => x.equals(r.recipientOwner))) blocker = "Recipient is no longer approved";
          return (
            <Card
              key={r.address.toBase58()}
              title={
                <span className="flex flex-wrap items-center gap-3">
                  <span className="font-mono text-base tabular-nums">{fmtAmount(r.amount, decimals)}</span>
                  {expired ? <Badge tone="bad">expired</Badge> : <Badge tone="warn">pending · {fmtCountdown(r.expiresAt, nowMs)}</Badge>}
                </span>
              }
              actions={
                <>
                  {role.isOwner && !expired && (
                    <Button size="sm" variant="primary" disabled={!!blocker} title={blocker ?? undefined} onClick={() => setModal({ kind: "approve", req: r })}>
                      Approve
                    </Button>
                  )}
                  {(role.isOwner || role.isGuardian) && (
                    <Button size="sm" variant="danger" onClick={() => setModal({ kind: "deny", req: r })}>
                      {expired ? "Clean up" : "Deny"}
                    </Button>
                  )}
                </>
              }
            >
              <div className="mb-4 text-sm">
                <span className="text-xs uppercase tracking-wide text-faint">Purpose</span>
                <p className="mt-1 text-fg">{r.purpose || <span className="text-faint">none</span>}</p>
              </div>
              <KV
                rows={[
                  ["Agent", <span key="a" className="flex flex-wrap items-center gap-2">{agent?.label && <span>{agent.label}</span>}<Addr value={r.agent} short /></span>],
                  ["Recipient (owner)", <Addr key="r" value={r.recipientOwner} />],
                  ["Destination token acct", <Addr key="d" value={r.destination} />],
                  ["Mint", <Addr key="m" value={r.mint} />],
                  ["Created", <span key="c" className="font-mono text-xs">{fmtTime(r.createdAt)}</span>],
                  ["Expires", <span key="e" className="font-mono text-xs">{fmtTime(r.expiresAt)}</span>],
                  ["Nonce / request id", <span key="n" className="font-mono text-xs">{r.nonce.toString()} · {r.requestId}</span>],
                  ["Request account", <Addr key="q" value={r.address} />],
                ]}
              />
              {blocker && !expired && role.isOwner && <p className="mt-3 text-xs text-warn">Cannot approve: {blocker}. The program would reject it.</p>}
            </Card>
          );
        })
      )}
      <DataFootnote data={data} />
      {modal && <DecisionModal kind={modal.kind} req={modal.req} label={agents.get(modal.req.agentAuthorization.toBase58())?.label} decimals={data.decimals.get(modal.req.mint.toBase58())} onClose={() => setModal(null)} />}
    </div>
  );
}

function DecisionModal({ kind, req, label, decimals, onClose }: { kind: "approve" | "deny"; req: RequestInfo; label?: string; decimals?: number; onClose(): void }) {
  const { run } = useTx();
  const approve = kind === "approve";
  return (
    <ActionModal
      open
      onClose={onClose}
      title={approve ? "Approve request" : "Deny request"}
      submitLabel={approve ? `Approve & send ${fmtAmount(req.amount, decimals)}` : "Deny"}
      danger={!approve}
      onSubmit={() => (approve ? run("Approve request", (c) => c.approveRequest(req.address)) : run("Deny request", (c) => c.denyRequest(req.address)))}
    >
      <p className="text-sm text-muted">
        {approve ? (
          <>
            Tokens move immediately from the vault to <span className="font-mono text-fg">{shortAddr(req.recipientOwner, 6)}</span> and a record with outcome{" "}
            <span className="font-mono">approved_by_owner</span> is written. The amount counts against {label ?? "the agent"}&apos;s daily window.
          </>
        ) : (
          <>The request account is closed and its rent returned to the payer. No tokens move.</>
        )}
      </p>
      <div className="rounded-md border border-line bg-bg p-3 text-sm">
        <div className="font-mono text-lg">{fmtAmount(req.amount, decimals)}</div>
        <div className="mt-1 text-muted">{req.purpose}</div>
      </div>
    </ActionModal>
  );
}
