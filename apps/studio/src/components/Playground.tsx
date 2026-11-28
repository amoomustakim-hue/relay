"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import { Keypair, PublicKey } from "@solana/web3.js";
import { currentWindow, explorerTx, KeypairWallet, RelayClient, remainingAllowance, toBaseUnits } from "@relay-protocol/sdk";
import { useRelay } from "@/lib/relay";
import { useTx } from "@/lib/tx";
import { errMessage, fmtAmount, shortAddr } from "@/lib/format";
import { SANDBOX_DECIMALS, SandboxRecord } from "@/lib/sandbox";
import { Mascot } from "./brand";
import { cx, Spinner } from "./ui";

interface ResultCard {
  id: number;
  title: string;
  actor: "agent" | "owner";
  tone: "good" | "bad" | "warn" | "accent";
  badge: string;
  why: string;
  signature?: string;
}

const WHY: Record<string, string> = {
  executed: "Within the $50-per-payment and $100-per-day rules, to an approved supplier: the program moved the money and wrote an on-chain record.",
  ExceedsPerTransactionLimit: "$100 is above the agent's $50-per-payment limit. The Solana program rejected it on-chain, not this website.",
  ExceedsDailyLimit: "Today's $100 budget is used up. The program refuses anything more until the 24-hour window resets.",
  RecipientNotApproved: "That wallet isn't on the agent's approved list, so the program refused to pay it.",
  AgentRevoked: "You revoked this agent. Its key still signs, but the program refuses everything it asks for.",
  AccountSuspended: "The account is frozen, which blocks all agent payments.",
  ExceedsApprovalLimit: "Above the $500 approval limit: the agent can't even ask.",
  InsufficientVaultBalance: "The vault doesn't hold enough dUSDC for this payment.",
};

let cardId = 1;

/** Agent playground: the burner agent key (in this browser) tries payments; the owner approves or revokes. */
export function Playground({ rec, agentKp, revoked, onChanged }: { rec: SandboxRecord; agentKp: Keypair; revoked: boolean; onChanged(): Promise<void> | void }) {
  const { readClient, walletClient } = useRelay();
  const { confirm } = useTx();
  const ea = useMemo(() => new PublicKey(rec.executionAccount), [rec]);
  const mint = useMemo(() => new PublicKey(rec.mint), [rec]);
  const supplier = useMemo(() => new PublicKey(rec.supplier), [rec]);
  const agentClient = useMemo(() => new RelayClient(readClient.connection, new KeypairWallet(agentKp)), [readClient, agentKp]);

  const [busy, setBusy] = useState<string | null>(null);
  const [cards, setCards] = useState<ResultCard[]>([]);
  const [live, setLive] = useState<{ vault: bigint; spent: bigint; remaining: bigint; supplierBal: bigint | null; requests: PublicKey[] } | null>(null);

  const loadLive = useCallback(async () => {
    try {
      const now = BigInt(Math.floor(Date.now() / 1000));
      const [vault, policy, requests, supplierBal] = await Promise.all([
        readClient.fetchVault(ea, mint),
        readClient.fetchPolicy(ea, agentKp.publicKey, mint),
        readClient.listRequests(ea),
        readClient.connection
          .getTokenAccountBalance(getAssociatedTokenAddressSync(mint, supplier))
          .then((b) => BigInt(b.value.amount))
          .catch(() => null),
      ]);
      const st = { windowStart: policy.windowStart, spentInWindow: policy.spentInWindow };
      setLive({
        vault: vault.balance,
        spent: currentWindow(st, now).spentInWindow,
        remaining: remainingAllowance({ maxPerTx: policy.maxPerTx, dailyLimit: policy.dailyLimit }, st, now),
        supplierBal,
        requests: requests.filter((r) => r.expiresAt > now).map((r) => r.address),
      });
    } catch (e) {
      console.error("[relay playground] live state", e);
    }
  }, [readClient, ea, mint, supplier, agentKp]);
  useEffect(() => {
    void loadLive();
  }, [loadLive]);

  const push = (c: Omit<ResultCard, "id">) => setCards((cs) => [{ ...c, id: cardId++ }, ...cs]);

  const act = async (label: string, lines: string[], signer: "agent" | "owner", fn: () => Promise<void>) => {
    if (!(await confirm(label, { lines, signer }))) return;
    setBusy(label);
    try {
      await fn();
    } catch (e) {
      const sig = (e as { signature?: string })?.signature;
      const name = (e as { info?: { name: string } })?.info?.name;
      push({ title: label, actor: signer, tone: "bad", badge: name ?? "error", why: WHY[name ?? ""] ?? errMessage(e), signature: sig });
      console.error(`[relay playground] ${label}`, e);
    } finally {
      setBusy(null);
      await Promise.all([loadLive(), onChanged()]);
    }
  };

  const agentPay = (label: string, amount: string, recipient: PublicKey, forceOnChain: boolean, purpose: string, lines: string[]) =>
    act(label, lines, "agent", async () => {
      const res = await agentClient.executeTransfer({ executionAccount: ea, mint, recipient, amount: toBaseUnits(amount, SANDBOX_DECIMALS), purpose, skipPreflight: forceOnChain });
      if (res.ok) {
        push({ title: label, actor: "agent", tone: res.outcome === "blocked_by_breaker" ? "warn" : "good", badge: res.outcome.replace(/_/g, " "), why: WHY[res.outcome] ?? "Confirmed on-chain.", signature: res.signature });
      } else {
        const name = res.error?.name ?? "rejected";
        const where = res.landed ? " The transaction landed on Devnet and failed inside the RELAY program: open it to read the error in the logs." : " Rejected in simulation, so it never landed.";
        push({ title: label, actor: "agent", tone: "bad", badge: name, why: `${WHY[name] ?? res.error?.message ?? ""}${where}`, signature: res.signature });
      }
    });

  const request = () =>
    act("Agent asks you to approve $80", ["The agent files an on-chain request for $80 to the supplier", "$80 is over its $50 limit but under the $500 approval limit", "No money moves until you approve"], "agent", async () => {
      const res = await agentClient.requestTransfer({ executionAccount: ea, mint, recipient: supplier, amount: toBaseUnits("80", SANDBOX_DECIMALS), purpose: "Annual license (needs approval)", ttlSeconds: 3600 });
      if (res.ok) push({ title: "Agent asks you to approve $80", actor: "agent", tone: "accent", badge: "request created", why: "Over its $50 limit but within the $500 approval limit, so the agent may only ask. Approve it below.", signature: res.signature });
      else push({ title: "Agent asks you to approve $80", actor: "agent", tone: "bad", badge: res.error?.name ?? "rejected", why: WHY[res.error?.name ?? ""] ?? res.error?.message ?? "", signature: res.signature });
    });

  const approve = (req: PublicKey) =>
    act("Approve the $80 request", ["Send $80 dUSDC from your vault to the supplier", "Recorded on-chain as approved by owner", "Counts toward the agent's daily budget"], "owner", async () => {
      if (!walletClient) throw new Error("Your signer isn't available. Reconnect your wallet.");
      const res = await walletClient.approveRequest(req);
      push({ title: "You approved $80", actor: "owner", tone: "accent", badge: "approved by owner", why: "You signed the approval: the vault paid the supplier and the record says approved_by_owner.", signature: res.signature });
    });

  const revoke = () =>
    act("Revoke the agent", ["Permanently revoke this agent's permissions", "Its key can never move funds from this account again", "Pending requests can no longer be approved"], "owner", async () => {
      if (!walletClient) throw new Error("Your signer isn't available. Reconnect your wallet.");
      const res = await walletClient.revokeAgent(ea, agentKp.publicKey);
      push({ title: "You revoked the agent", actor: "owner", tone: "warn", badge: "revoked", why: "Revocation is permanent in v1. Try paying again to see the program refuse.", signature: res.signature });
    });

  const d = (v: bigint | null | undefined) => (v === null || v === undefined ? "…" : `$${fmtAmount(v, SANDBOX_DECIMALS)}`);
  const disabled = !!busy;
  const pct = live ? Math.min(100, Number((live.spent * 100n) / (100n * 10n ** BigInt(SANDBOX_DECIMALS)))) : 0;

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1.15fr]">
      {/* left: status + controls */}
      <div className="space-y-4">
        <div className="rounded-[32px] bg-navy p-6 text-white">
          <div className="flex items-center gap-3">
            <Mascot size={48} tone="light" mood={revoked ? "sad" : busy ? "wow" : "happy"} />
            <div>
              <div className="font-display text-lg font-bold">demo agent</div>
              <div className="font-mono text-[11px] text-white/60">{shortAddr(agentKp.publicKey.toBase58(), 6)}</div>
            </div>
            <span className={cx("ml-auto rounded-full px-2.5 py-1 text-[11px] font-bold", revoked ? "bg-bad text-white" : "bg-teal text-navy")}>{revoked ? "Revoked" : "Active"}</span>
          </div>
          <div className="mt-6 text-xs font-semibold uppercase tracking-wider text-sun">Allowance left today</div>
          <div className="mt-1 font-display text-5xl font-bold tracking-tight tabular-nums">{revoked ? "$0" : d(live?.remaining)}</div>
          <div className="mt-4 h-2.5 overflow-hidden rounded-full bg-white/10">
            <div className="h-full rounded-full bg-sun transition-all" style={{ width: `${pct}%` }} />
          </div>
          <div className="mt-2 flex justify-between text-xs text-white/60">
            <span>Spent {d(live?.spent)} of $100 today</span>
            <span>$50 max per payment</span>
          </div>
          <div className="mt-5 grid grid-cols-2 gap-2 text-sm">
            <div className="rounded-2xl bg-white/5 px-3 py-2">
              <div className="text-[11px] text-white/50">Vault</div>
              <div className="font-semibold tabular-nums">{d(live?.vault)}</div>
            </div>
            <div className="rounded-2xl bg-white/5 px-3 py-2">
              <div className="text-[11px] text-white/50">Supplier received</div>
              <div className="font-semibold tabular-nums">{d(live?.supplierBal ?? 0n)}</div>
            </div>
          </div>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2">
          <Action who="agent" disabled={disabled || revoked} label="Pay supplier $20" hint="Within the rules" onClick={() => agentPay("Pay supplier $20", "20", supplier, false, "Supplier invoice #1042", ["The agent pays $20 dUSDC to the approved supplier", "Within $50 per payment and $100 per day"])} />
          <Action who="agent" disabled={disabled || revoked} label="Pay supplier $100" hint="Over the $50 limit" onClick={() => agentPay("Pay supplier $100", "100", supplier, true, "Oversized invoice", ["The agent tries to pay $100: over its $50 limit", "Sent straight to the chain so the program itself rejects it"])} />
          <Action who="agent" disabled={disabled || revoked} label="Pay a stranger $5" hint="Not an approved wallet" onClick={() => agentPay("Pay a stranger $5", "5", Keypair.generate().publicKey, true, "Unknown wallet", ["The agent tries to pay $5 to a random wallet", "Sent straight to the chain so the program itself rejects it"])} />
          <Action who="agent" disabled={disabled || revoked} label="Ask to spend $80" hint="Needs your approval" onClick={() => void request()} />
          {(live?.requests ?? []).map((r) => (
            <Action key={r.toBase58()} who="owner" disabled={disabled || revoked} label="Approve $80" hint={`Request ${shortAddr(r)}`} onClick={() => void approve(r)} highlight />
          ))}
          {!revoked ? (
            <Action who="owner" disabled={disabled} label="Revoke agent" hint="Permanent" onClick={() => void revoke()} />
          ) : (
            <Action who="agent" disabled={disabled} label="Try paying again" hint="After revocation" onClick={() => agentPay("Revoked agent pays $1", "1", supplier, true, "After revocation", ["The revoked agent tries to pay $1", "Sent straight to the chain so the program itself rejects it"])} />
          )}
        </div>
        <p className="text-xs leading-relaxed text-muted">
          Agent buttons are signed by the agent&apos;s own key in this browser; &ldquo;you&rdquo; buttons are signed by your account. Rejected payments are sent with{" "}
          <span className="font-mono">skipPreflight</span> so they land on Devnet and fail inside the program, where anyone can verify them.
        </p>
      </div>

      {/* right: results */}
      <div className="space-y-3">
        {busy && (
          <div className="flex items-center gap-2 rounded-[24px] bg-panel px-5 py-4 text-sm text-muted ring-1 ring-line">
            <Spinner /> {busy}…
          </div>
        )}
        {cards.length === 0 && !busy && (
          <div className="rounded-[32px] border-2 border-dashed border-line2 p-8 text-center">
            <Mascot size={64} mood="calm" className="mx-auto" />
            <p className="mt-3 font-display text-lg font-bold">Results show up here</p>
            <p className="mt-1 text-sm text-muted">Start with &ldquo;Pay supplier $20&rdquo;, then try to break the rules.</p>
          </div>
        )}
        {cards.map((c) => (
          <div key={c.id} className="rise rounded-[24px] bg-panel p-5 ring-1 ring-line">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-2 font-semibold">
                <span className={cx("rounded-full px-2 py-0.5 text-[10.5px] font-bold uppercase", c.actor === "agent" ? "bg-panel2 text-muted" : "bg-violet-soft text-accent")}>{c.actor === "agent" ? "agent" : "you"}</span>
                {c.title}
              </span>
              <span
                className={cx(
                  "rounded-full px-2.5 py-1 text-[11px] font-bold",
                  c.tone === "good" ? "bg-teal/20 text-good" : c.tone === "bad" ? "bg-coral/20 text-bad" : c.tone === "warn" ? "bg-sun-soft text-warn" : "bg-violet-soft text-accent",
                )}
              >
                {c.badge}
              </span>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-muted">{c.why}</p>
            {c.signature && (
              <a href={explorerTx(c.signature)} target="_blank" rel="noreferrer" className="mt-2 inline-block font-mono text-xs font-semibold text-accent hover:underline">
                {c.signature.slice(0, 18)}… on Explorer ↗
              </a>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function Action({ who, label, hint, onClick, disabled, highlight }: { who: "agent" | "owner"; label: string; hint: string; onClick(): void; disabled?: boolean; highlight?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cx(
        "flex items-center justify-between gap-3 rounded-[22px] px-4 py-3.5 text-left transition disabled:cursor-not-allowed disabled:opacity-40",
        highlight ? "bg-sun hover:brightness-95" : who === "owner" ? "bg-violet text-white hover:bg-accent-strong" : "bg-panel ring-1 ring-line hover:ring-line2",
      )}
    >
      <span>
        <span className="block text-[14.5px] font-semibold">{label}</span>
        <span className={cx("block text-xs", who === "owner" && !highlight ? "text-white/75" : "text-muted")}>{hint}</span>
      </span>
      <span className={cx("text-[10.5px] font-bold uppercase tracking-wide", who === "owner" && !highlight ? "text-white/80" : "text-faint")}>{who === "owner" ? "you" : "agent"}</span>
    </button>
  );
}
