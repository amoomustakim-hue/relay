"use client";

import { useState } from "react";
import { PublicKey } from "@solana/web3.js";
import { AgentInfo, currentWindow, hasOp, isExpired, Ops, PolicyInfo, remainingAllowance, VaultInfo, WINDOW_SECONDS } from "@relay-protocol/sdk";
import { AccountGate, DataFootnote } from "@/components/AccountGate";
import { ActionModal } from "@/components/ActionModal";
import { Addr, Badge, Button, Card, Empty, Field, inputCls, KV, monoInputCls, Notice, PageHeader } from "@/components/ui";
import { AccountData, useRelay } from "@/lib/relay";
import { useTx } from "@/lib/tx";
import { fmtAmount, fmtRelative, fmtTime, nowSec, parseAmount, parsePubkey } from "@/lib/format";
import { SPL_TOKEN_PROGRAM } from "@/lib/constants";

const MAX_RECIPIENTS = 16;
const TOKEN_PROGRAM = new PublicKey(SPL_TOKEN_PROGRAM);

type ModalState =
  | { kind: "authorize" }
  | { kind: "recipient"; agent: AgentInfo }
  | { kind: "removeRecipient"; agent: AgentInfo; recipient: PublicKey }
  | { kind: "program"; agent: AgentInfo }
  | { kind: "policy"; agent: AgentInfo; policy?: PolicyInfo }
  | { kind: "expiry"; agent: AgentInfo }
  | { kind: "revoke"; agent: AgentInfo }
  | null;

export default function AgentsPage() {
  return (
    <>
      <PageHeader title="Agents" subtitle="Agent keys authorized on the selected account, with per-mint spending policies enforced by the program." />
      <AccountGate>{(d) => <AgentsView data={d} />}</AccountGate>
    </>
  );
}

function AgentsView({ data }: { data: AccountData }) {
  const { role } = useRelay();
  const [modal, setModal] = useState<ModalState>(null);
  const close = () => setModal(null);
  const ea = data.account.address;
  const agents = [...data.agents].sort((a, b) => (a.status === b.status ? Number(b.createdAt - a.createdAt) : a.status === "active" ? -1 : 1));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-sm text-muted">
          {data.agents.length} authorization{data.agents.length === 1 ? "" : "s"} · {data.agents.filter((a) => a.status === "active").length} active
        </div>
        {role.isOwner && (
          <Button variant="primary" onClick={() => setModal({ kind: "authorize" })}>
            Authorize agent
          </Button>
        )}
      </div>

      {data.agents.length === 0 ? (
        <Empty title="No agents authorized">The owner authorizes an agent key, approves recipients and the SPL Token program, then sets a per-mint policy.</Empty>
      ) : (
        agents.map((a) => (
          <AgentCard
            key={a.address.toBase58()}
            agent={a}
            policies={data.policies.filter((p) => p.agentAuthorization.equals(a.address))}
            vaults={data.vaults}
            onAction={setModal}
          />
        ))
      )}
      <DataFootnote data={data} />

      <AuthorizeModal open={modal?.kind === "authorize"} onClose={close} ea={ea} />
      {modal?.kind === "recipient" && <RecipientModal agent={modal.agent} ea={ea} onClose={close} />}
      {modal?.kind === "removeRecipient" && <RemoveRecipientModal agent={modal.agent} recipient={modal.recipient} ea={ea} onClose={close} />}
      {modal?.kind === "program" && <ProgramModal agent={modal.agent} ea={ea} onClose={close} />}
      {modal?.kind === "policy" && <PolicyModal agent={modal.agent} policy={modal.policy} vaults={data.vaults} existing={data.policies} ea={ea} onClose={close} />}
      {modal?.kind === "expiry" && <ExpiryModal agent={modal.agent} ea={ea} onClose={close} />}
      {modal?.kind === "revoke" && <RevokeModal agent={modal.agent} ea={ea} onClose={close} />}
    </div>
  );
}

function AgentCard({ agent: a, policies, vaults, onAction }: { agent: AgentInfo; policies: PolicyInfo[]; vaults: VaultInfo[]; onAction(m: ModalState): void }) {
  const { role } = useRelay();
  const now = nowSec();
  const expired = isExpired(a.expiresAt, now);
  const active = a.status === "active";
  const owner = role.isOwner && active;
  const tokenApproved = a.approvedPrograms.some((p) => p.equals(TOKEN_PROGRAM));
  const policyMints = new Set(policies.map((p) => p.mint.toBase58()));
  const unconfiguredVaults = vaults.filter((v) => !policyMints.has(v.mint.toBase58()));

  return (
    <Card
      title={
        <span className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold">{a.label || "unlabelled"}</span>
          {!active ? <Badge tone="bad">revoked</Badge> : expired ? <Badge tone="warn">expired</Badge> : <Badge tone="good">active</Badge>}
        </span>
      }
      actions={
        <>
          {owner && (
            <Button size="sm" onClick={() => onAction({ kind: "expiry", agent: a })}>
              Edit expiry
            </Button>
          )}
          {active && (role.isOwner || role.isGuardian) && (
            <Button size="sm" variant="danger" onClick={() => onAction({ kind: "revoke", agent: a })}>
              Revoke
            </Button>
          )}
        </>
      }
    >
      <div className="grid gap-6 lg:grid-cols-2">
        <KV
          rows={[
            ["Agent key", <Addr key="k" value={a.agent} />],
            ["Authorization", <Addr key="p" value={a.address} />],
            [
              "Allowed ops",
              <span key="o" className="flex flex-wrap gap-1.5">
                {hasOp(a.allowedOps, Ops.TRANSFER) ? <Badge tone="accent">transfer</Badge> : null}
                {a.allowedOps & ~Ops.TRANSFER ? <Badge>bits 0x{(a.allowedOps & ~Ops.TRANSFER).toString(16)}</Badge> : null}
                {a.allowedOps === 0 && <span className="text-faint">none</span>}
              </span>,
            ],
            ["Expires", a.expiresAt === null ? <span key="e" className="text-muted">never</span> : <span key="e" className="font-mono text-xs">{fmtTime(a.expiresAt)} <span className="font-sans text-muted">({fmtRelative(a.expiresAt)})</span></span>],
            ["Next nonce", <span key="n" className="font-mono">{a.nextNonce.toString()}</span>],
            ["Last executed", <span key="l" className="font-mono text-xs">{a.lastExecutedAt ? fmtTime(a.lastExecutedAt) : "never"}</span>],
            ["Authorized", <span key="c" className="font-mono text-xs">{fmtTime(a.createdAt)}</span>],
          ]}
        />
        <div className="space-y-5">
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs uppercase tracking-wide text-faint">Approved programs ({a.approvedPrograms.length}/8)</span>
              {owner && !tokenApproved && (
                <Button size="sm" onClick={() => onAction({ kind: "program", agent: a })}>
                  Approve SPL Token
                </Button>
              )}
            </div>
            {a.approvedPrograms.length === 0 ? (
              <p className="text-sm text-faint">None. The agent cannot execute until the SPL Token program is approved.</p>
            ) : (
              <ul className="space-y-1">
                {a.approvedPrograms.map((p) => (
                  <li key={p.toBase58()} className="flex flex-wrap items-center gap-2">
                    <Addr value={p} short />
                    {p.equals(TOKEN_PROGRAM) && <span className="text-xs text-muted">SPL Token</span>}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs uppercase tracking-wide text-faint">
                Approved recipients ({a.approvedRecipients.length}/{MAX_RECIPIENTS})
              </span>
              {owner && a.approvedRecipients.length < MAX_RECIPIENTS && (
                <Button size="sm" onClick={() => onAction({ kind: "recipient", agent: a })}>
                  Add recipient
                </Button>
              )}
            </div>
            {a.approvedRecipients.length === 0 ? (
              <p className="text-sm text-faint">None. The agent cannot pay anyone.</p>
            ) : (
              <ul className="space-y-1">
                {a.approvedRecipients.map((r) => (
                  <li key={r.toBase58()} className="flex items-center justify-between gap-2">
                    <Addr value={r} short />
                    {owner && (
                      <Button size="sm" variant="ghost" onClick={() => onAction({ kind: "removeRecipient", agent: a, recipient: r })}>
                        Remove
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>

      <div className="mt-6">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs uppercase tracking-wide text-faint">Spending policies</span>
          {owner && unconfiguredVaults.length > 0 && (
            <Button size="sm" onClick={() => onAction({ kind: "policy", agent: a })}>
              Configure policy
            </Button>
          )}
        </div>
        {policies.length === 0 ? (
          <p className="text-sm text-faint">No policy: deny by default. The agent cannot spend any mint.</p>
        ) : (
          <div className="overflow-x-auto rounded-md border border-line">
            <table className="w-full min-w-[760px] text-sm">
              <thead>
                <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-faint">
                  <th className="px-3 py-2 font-medium">Mint</th>
                  <th className="px-3 py-2 text-right font-medium">Max / tx</th>
                  <th className="px-3 py-2 text-right font-medium">Daily limit</th>
                  <th className="px-3 py-2 text-right font-medium">Approval limit</th>
                  <th className="px-3 py-2 text-right font-medium">Spent (window)</th>
                  <th className="px-3 py-2 text-right font-medium">Remaining</th>
                  <th className="px-3 py-2 text-right font-medium">Lifetime · txs</th>
                  {owner && <th className="px-3 py-2" />}
                </tr>
              </thead>
              <tbody className="divide-y divide-line font-mono tabular-nums">
                {policies.map((p) => {
                  const limits = { maxPerTx: p.maxPerTx, dailyLimit: p.dailyLimit };
                  const state = { windowStart: p.windowStart, spentInWindow: p.spentInWindow };
                  const w = currentWindow(state, now);
                  const remaining = active && !expired ? remainingAllowance(limits, state, now) : 0n;
                  return (
                    <tr key={p.address.toBase58()}>
                      <td className="px-3 py-2 font-sans">
                        <Addr value={p.mint} short />
                      </td>
                      <td className="px-3 py-2 text-right">{fmtAmount(p.maxPerTx, p.decimals)}</td>
                      <td className="px-3 py-2 text-right">{fmtAmount(p.dailyLimit, p.decimals)}</td>
                      <td className="px-3 py-2 text-right">{p.approvalLimit === 0n ? <span className="text-faint">off</span> : fmtAmount(p.approvalLimit, p.decimals)}</td>
                      <td className="px-3 py-2 text-right">
                        {fmtAmount(w.spentInWindow, p.decimals)}
                        {w.spentInWindow > 0n && <div className="font-sans text-[11px] text-faint">resets {fmtRelative(w.windowStart + BigInt(WINDOW_SECONDS))}</div>}
                      </td>
                      <td className="px-3 py-2 text-right text-accent">{fmtAmount(remaining, p.decimals)}</td>
                      <td className="px-3 py-2 text-right text-muted">
                        {fmtAmount(p.lifetimeSpent, p.decimals)} · {p.txCount.toString()}
                      </td>
                      {owner && (
                        <td className="px-3 py-2 text-right font-sans">
                          <Button size="sm" onClick={() => onAction({ kind: "policy", agent: a, policy: p })}>
                            Update limits
                          </Button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {policies.length > 0 && (
          <p className="mt-2 text-xs text-faint">Remaining = what the agent can move autonomously right now (min of max-per-tx and what is left of the daily limit), computed with the SDK&apos;s policy mirror. The program is the authority.</p>
        )}
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------- modals

function AuthorizeModal({ open, onClose, ea }: { open: boolean; onClose(): void; ea: PublicKey }) {
  const { run } = useTx();
  const [agent, setAgent] = useState("");
  const [label, setLabel] = useState("");
  const [expiry, setExpiry] = useState("");
  const pk = parsePubkey(agent);
  const labelBytes = new TextEncoder().encode(label).length;
  const expTs = expiry ? Math.floor(new Date(expiry).getTime() / 1000) : null;
  const expErr = expTs !== null && (Number.isNaN(expTs) || expTs <= Date.now() / 1000) ? "Must be in the future" : null;
  return (
    <ActionModal
      open={open}
      onClose={onClose}
      title="Authorize agent"
      submitLabel="Authorize"
      canSubmit={!!pk && labelBytes <= 32 && !expErr}
      onSubmit={() => run("Authorize agent", (c) => c.authorizeAgent({ executionAccount: ea, agent: pk!, label: label.trim() || "agent", allowedOps: Ops.TRANSFER, expiresAt: expTs }))}
    >
      <Field label="Agent public key" hint="The agent's signing key. RELAY never needs its private key." error={agent.trim() && !pk ? "Invalid address" : null}>
        <input className={monoInputCls} value={agent} onChange={(e) => setAgent(e.target.value)} spellCheck={false} autoFocus />
      </Field>
      <Field label="Label" hint={`${labelBytes}/32 bytes`} error={labelBytes > 32 ? "At most 32 bytes" : null}>
        <input className={inputCls} value={label} onChange={(e) => setLabel(e.target.value)} placeholder="procurement-bot" />
      </Field>
      <Field label="Expires (optional, local time)" error={expErr}>
        <input type="datetime-local" className={inputCls} value={expiry} onChange={(e) => setExpiry(e.target.value)} />
      </Field>
      <p className="text-xs text-muted">Allowed operations: transfer. Next, approve the SPL Token program, add recipients and configure a per-mint policy.</p>
    </ActionModal>
  );
}

function RecipientModal({ agent, ea, onClose }: { agent: AgentInfo; ea: PublicKey; onClose(): void }) {
  const { run } = useTx();
  const [v, setV] = useState("");
  const pk = parsePubkey(v);
  const dup = !!pk && agent.approvedRecipients.some((r) => r.equals(pk));
  return (
    <ActionModal open onClose={onClose} title={`Add recipient · ${agent.label}`} submitLabel="Add recipient" canSubmit={!!pk && !dup} onSubmit={() => run("Add recipient", (c) => c.addApprovedRecipient(ea, agent.agent, pk!))}>
      <Field label="Recipient wallet (owner) address" hint="A wallet owner, not a token account. The agent may pay this wallet's token accounts." error={v.trim() && !pk ? "Invalid address" : dup ? "Already approved" : null}>
        <input className={monoInputCls} value={v} onChange={(e) => setV(e.target.value)} spellCheck={false} autoFocus />
      </Field>
    </ActionModal>
  );
}

function RemoveRecipientModal({ agent, recipient, ea, onClose }: { agent: AgentInfo; recipient: PublicKey; ea: PublicKey; onClose(): void }) {
  const { run } = useTx();
  return (
    <ActionModal open onClose={onClose} title={`Remove recipient · ${agent.label}`} submitLabel="Remove" danger onSubmit={() => run("Remove recipient", (c) => c.removeApprovedRecipient(ea, agent.agent, recipient))}>
      <p className="text-sm text-muted">
        The agent will no longer be able to pay <span className="break-all font-mono text-fg">{recipient.toBase58()}</span>.
      </p>
    </ActionModal>
  );
}

function ProgramModal({ agent, ea, onClose }: { agent: AgentInfo; ea: PublicKey; onClose(): void }) {
  const { run } = useTx();
  return (
    <ActionModal open onClose={onClose} title="Approve SPL Token program" submitLabel="Approve" onSubmit={() => run("Approve SPL Token program", (c) => c.addApprovedProgram(ea, agent.agent, TOKEN_PROGRAM))}>
      <p className="text-sm text-muted">
        Allows <span className="text-fg">{agent.label}</span> to cause RELAY to CPI into the SPL Token program (<span className="font-mono text-xs">{SPL_TOKEN_PROGRAM}</span>). In v1 this is
        the only supported target.
      </p>
    </ActionModal>
  );
}

function PolicyModal({ agent, policy, vaults, existing, ea, onClose }: { agent: AgentInfo; policy?: PolicyInfo; vaults: VaultInfo[]; existing: PolicyInfo[]; ea: PublicKey; onClose(): void }) {
  const { run } = useTx();
  const configured = new Set(existing.filter((p) => p.agentAuthorization.equals(agent.address)).map((p) => p.mint.toBase58()));
  const choices = policy ? [] : vaults.filter((v) => !configured.has(v.mint.toBase58()));
  const [mint, setMint] = useState(policy?.mint.toBase58() ?? choices[0]?.mint.toBase58() ?? "");
  const decimals = policy?.decimals ?? vaults.find((v) => v.mint.toBase58() === mint)?.decimals ?? 0;
  const init = (v?: bigint) => (v === undefined || v === 0n ? "" : fmtAmount(v, decimals).replace(/,/g, ""));
  const [maxPerTx, setMax] = useState(init(policy?.maxPerTx));
  const [daily, setDaily] = useState(init(policy?.dailyLimit));
  const [approval, setApproval] = useState(init(policy?.approvalLimit));

  const m = parseAmount(maxPerTx, decimals);
  const d = parseAmount(daily, decimals);
  const ap = parseAmount(approval || "0", decimals, { allowZero: true });
  let rel: string | null = null;
  if (m.value !== undefined && d.value !== undefined && m.value > d.value) rel = "Max per tx must not exceed the daily limit";
  else if (m.value !== undefined && ap.value !== undefined && ap.value !== 0n && ap.value <= m.value) rel = "Approval limit must be 0 (off) or greater than max per tx";
  const ok = !!mint && m.value !== undefined && d.value !== undefined && ap.value !== undefined && !rel;

  return (
    <ActionModal
      open
      onClose={onClose}
      title={`${policy ? "Update limits" : "Configure policy"} · ${agent.label}`}
      submitLabel={policy ? "Update limits" : "Create policy"}
      canSubmit={ok}
      onSubmit={() => {
        const params = { executionAccount: ea, agent: agent.agent, mint: new PublicKey(mint), maxPerTx: m.value!, dailyLimit: d.value!, approvalLimit: ap.value! };
        return policy ? run("Update spending limits", (c) => c.updateSpendingLimit(params)) : run("Configure policy", (c) => c.configurePolicy(params));
      }}
    >
      {policy ? (
        <div className="text-xs text-muted">
          Mint <span className="font-mono text-fg">{mint}</span> · {decimals} decimals
        </div>
      ) : choices.length === 0 ? (
        <Notice tone="warn">Every registered vault already has a policy for this agent. Register another asset first.</Notice>
      ) : (
        <Field label="Mint (registered vault)" hint={`${decimals} decimals. Amounts below are in whole tokens.`}>
          <select className={`${monoInputCls}`} value={mint} onChange={(e) => setMint(e.target.value)}>
            {choices.map((v) => (
              <option key={v.mint.toBase58()} value={v.mint.toBase58()}>
                {v.mint.toBase58()}
              </option>
            ))}
          </select>
        </Field>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Max per transaction" error={maxPerTx ? m.error : null}>
          <input className={monoInputCls} value={maxPerTx} onChange={(e) => setMax(e.target.value)} inputMode="decimal" placeholder="50" />
        </Field>
        <Field label="Daily limit (24h window)" error={daily ? d.error : null}>
          <input className={monoInputCls} value={daily} onChange={(e) => setDaily(e.target.value)} inputMode="decimal" placeholder="300" />
        </Field>
      </div>
      <Field label="Owner-approval limit (optional)" hint="Above max-per-tx and up to this amount, the agent may file a request for owner approval. 0 or empty disables escalation." error={approval ? ap.error : null}>
        <input className={monoInputCls} value={approval} onChange={(e) => setApproval(e.target.value)} inputMode="decimal" placeholder="0" />
      </Field>
      {rel && <p className="text-xs text-bad">{rel}</p>}
    </ActionModal>
  );
}

function ExpiryModal({ agent, ea, onClose }: { agent: AgentInfo; ea: PublicKey; onClose(): void }) {
  const { run } = useTx();
  const toLocal = (ts: bigint) => {
    const dt = new Date(Number(ts) * 1000);
    const pad = (n: number) => n.toString().padStart(2, "0");
    return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
  };
  const [expiry, setExpiry] = useState(agent.expiresAt ? toLocal(agent.expiresAt) : "");
  const expTs = expiry ? Math.floor(new Date(expiry).getTime() / 1000) : null;
  const expErr = expTs !== null && (Number.isNaN(expTs) || expTs <= Date.now() / 1000) ? "Must be in the future" : null;
  return (
    <ActionModal open onClose={onClose} title={`Edit expiry · ${agent.label}`} submitLabel="Save" canSubmit={!expErr} onSubmit={() => run("Update agent expiry", (c) => c.updateAgent(ea, agent.agent, agent.allowedOps, expTs))}>
      <Field label="Expires (local time)" hint="Leave empty for no expiry. Allowed operations are kept unchanged." error={expErr}>
        <input type="datetime-local" className={inputCls} value={expiry} onChange={(e) => setExpiry(e.target.value)} />
      </Field>
    </ActionModal>
  );
}

function RevokeModal({ agent, ea, onClose }: { agent: AgentInfo; ea: PublicKey; onClose(): void }) {
  const { run } = useTx();
  return (
    <ActionModal open onClose={onClose} title="Revoke agent" submitLabel="Revoke permanently" danger onSubmit={() => run("Revoke agent", (c) => c.revokeAgent(ea, agent.agent))}>
      <p className="text-sm text-muted">
        Revoking <span className="text-fg">{agent.label}</span> (<span className="font-mono text-xs">{agent.agent.toBase58()}</span>) is <strong className="text-bad">terminal</strong> in v1: the
        authorization cannot be re-activated and this key cannot be authorized again on this account. Pending requests from the agent can no longer be approved.
      </p>
    </ActionModal>
  );
}
