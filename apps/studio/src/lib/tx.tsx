"use client";

import { createContext, useCallback, useContext, useRef, useState } from "react";
import { explorerTx, RelayClient } from "@relay-protocol/sdk";
import { useRelay } from "./relay";
import { useSession } from "./session";
import { errMessage } from "./format";

interface Toast {
  id: number;
  kind: "pending" | "ok" | "error";
  title: string;
  detail?: string;
  href?: string;
}

export interface Review {
  /** Plain-language summary lines shown before signing. */
  lines: string[];
  /** Who signs: defaults to the owner. */
  signer?: "owner" | "agent";
}

interface TxCtx {
  /**
   * Run an owner/guardian action with the session's signer. When `review` is given, a
   * "Review & sign" sheet is shown first. Shows progress, the Explorer link on success or the
   * decoded RELAY error on failure, then refreshes account data.
   */
  run(label: string, fn: (client: RelayClient) => Promise<{ signature?: string } | unknown>, review?: Review): Promise<boolean>;
  /** Show the "Review & sign" sheet on its own; resolves true when the user confirms. */
  confirm(label: string, review: Review): Promise<boolean>;
  busy: boolean;
}

const Ctx = createContext<TxCtx | null>(null);
let nextId = 1;

export function TxProvider({ children }: { children: React.ReactNode }) {
  const { walletClient, refresh } = useRelay();
  const { session } = useSession();
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState<{ label: string; review: Review } | null>(null);
  const resolver = useRef<((ok: boolean) => void) | null>(null);

  const push = useCallback((t: Omit<Toast, "id">) => {
    const id = nextId++;
    setToasts((ts) => [...ts.slice(-3), { ...t, id }]);
    return id;
  }, []);
  const update = useCallback((id: number, t: Omit<Toast, "id">) => setToasts((ts) => ts.map((x) => (x.id === id ? { ...t, id } : x))), []);
  const dismiss = useCallback((id: number) => setToasts((ts) => ts.filter((x) => x.id !== id)), []);

  const confirm = useCallback((label: string, review: Review) => {
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
      setSheet({ label, review });
    });
  }, []);
  const close = (ok: boolean) => {
    resolver.current?.(ok);
    resolver.current = null;
    setSheet(null);
  };

  const run = useCallback<TxCtx["run"]>(
    async (label, fn, review) => {
      if (!walletClient) {
        push({ kind: "error", title: label, detail: session?.kind === "wallet" ? "Connect the wallet you signed in with." : "Sign in first." });
        return false;
      }
      if (review && !(await confirm(label, review))) return false;
      setBusy(true);
      const local = session?.kind === "demo";
      const id = push({ kind: "pending", title: label, detail: local ? "Signing with your demo key and sending to Devnet…" : "Approve in your wallet, then waiting for confirmation…" });
      try {
        const res = (await fn(walletClient)) as { signature?: string } | undefined;
        const sig = res && typeof res === "object" ? res.signature : undefined;
        update(id, { kind: "ok", title: `${label}: confirmed`, detail: sig ? `${sig.slice(0, 16)}…` : undefined, href: sig ? explorerTx(sig, "devnet") : undefined });
        await refresh();
        return true;
      } catch (e) {
        const sig = (e as { signature?: string })?.signature;
        update(id, { kind: "error", title: `${label}: failed`, detail: errMessage(e), href: sig ? explorerTx(sig, "devnet") : undefined });
        console.error(`[relay] ${label}`, e);
        return false;
      } finally {
        setBusy(false);
      }
    },
    [walletClient, push, update, refresh, confirm, session],
  );

  const who = sheet?.review.signer === "agent" ? "the agent's key (in this browser)" : session?.kind === "demo" ? "your demo key (in this browser)" : "your wallet";

  return (
    <Ctx.Provider value={{ run, confirm, busy }}>
      {children}
      {sheet && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-navy/40 backdrop-blur-[2px] sm:items-center" onMouseDown={() => close(false)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Review and sign"
            className="rise w-full rounded-t-[32px] bg-panel p-6 shadow-2xl sm:max-w-md sm:rounded-[32px]"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="text-xs font-semibold uppercase tracking-wider text-accent">Review & sign</div>
            <h3 className="mt-1 font-display text-2xl font-bold tracking-tight">{sheet.label}</h3>
            <ul className="mt-4 space-y-2">
              {sheet.review.lines.map((l) => (
                <li key={l} className="flex gap-2.5 text-[14px] leading-snug text-fg">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
                  {l}
                </li>
              ))}
            </ul>
            <p className="mt-4 rounded-2xl bg-panel2 px-4 py-3 text-xs text-muted">
              Signed by {who}. Devnet only: nothing here has real value. The RELAY program decides whether it succeeds.
            </p>
            <div className="mt-5 flex gap-2">
              <button className="h-11 flex-1 rounded-full border border-line2 text-sm font-semibold hover:bg-panel2" onClick={() => close(false)}>
                Cancel
              </button>
              <button className="h-11 flex-1 rounded-full bg-navy text-sm font-semibold text-white hover:bg-navy2" onClick={() => close(true)} autoFocus>
                Sign & send
              </button>
            </div>
          </div>
        </div>
      )}
      <div className="fixed bottom-4 left-4 right-4 z-50 flex flex-col gap-2 sm:left-auto sm:w-96" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`rounded-2xl px-4 py-3 text-sm shadow-lg ${t.kind === "error" ? "bg-bad text-white" : t.kind === "ok" ? "bg-navy text-white" : "bg-panel text-fg ring-1 ring-line"}`}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="font-semibold">{t.title}</div>
                {t.detail && <div className="mt-0.5 break-words font-mono text-xs opacity-80">{t.detail}</div>}
                {t.href && (
                  <a href={t.href} target="_blank" rel="noreferrer" className="mt-1 inline-block text-xs font-semibold underline">
                    View on Explorer ↗
                  </a>
                )}
              </div>
              {t.kind !== "pending" && (
                <button onClick={() => dismiss(t.id)} className="opacity-70 hover:opacity-100" aria-label="Dismiss">
                  ×
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

export function useTx(): TxCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error("useTx outside TxProvider");
  return v;
}
