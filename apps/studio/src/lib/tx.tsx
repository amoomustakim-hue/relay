"use client";

import { createContext, useCallback, useContext, useState } from "react";
import { explorerTx, RelayClient } from "@relay-protocol/sdk";
import { useRelay } from "./relay";
import { errMessage } from "./format";

interface Toast {
  id: number;
  kind: "pending" | "ok" | "error";
  title: string;
  detail?: string;
  href?: string;
}

interface TxCtx {
  /**
   * Run an owner/guardian action with the connected wallet. Shows progress, the Explorer link on
   * success or the decoded RELAY error on failure, then refreshes account data.
   */
  run(label: string, fn: (client: RelayClient) => Promise<{ signature?: string } | unknown>): Promise<boolean>;
  busy: boolean;
}

const Ctx = createContext<TxCtx | null>(null);
let nextId = 1;

export function TxProvider({ children }: { children: React.ReactNode }) {
  const { walletClient, refresh } = useRelay();
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [busy, setBusy] = useState(false);

  const push = useCallback((t: Omit<Toast, "id">) => {
    const id = nextId++;
    setToasts((ts) => [...ts.slice(-3), { ...t, id }]);
    return id;
  }, []);
  const update = useCallback((id: number, t: Omit<Toast, "id">) => setToasts((ts) => ts.map((x) => (x.id === id ? { ...t, id } : x))), []);
  const dismiss = useCallback((id: number) => setToasts((ts) => ts.filter((x) => x.id !== id)), []);

  const run = useCallback<TxCtx["run"]>(
    async (label, fn) => {
      if (!walletClient) {
        push({ kind: "error", title: label, detail: "Connect a wallet first." });
        return false;
      }
      setBusy(true);
      const id = push({ kind: "pending", title: label, detail: "Approve in your wallet, then waiting for confirmation…" });
      try {
        const res = (await fn(walletClient)) as { signature?: string } | undefined;
        const sig = res && typeof res === "object" ? res.signature : undefined;
        update(id, {
          kind: "ok",
          title: `${label}: confirmed`,
          detail: sig ? `${sig.slice(0, 16)}…` : undefined,
          href: sig ? explorerTx(sig, "devnet") : undefined,
        });
        await refresh();
        return true;
      } catch (e) {
        const sig = (e as { signature?: string })?.signature;
        update(id, { kind: "error", title: `${label}: failed`, detail: errMessage(e), href: sig ? explorerTx(sig, "devnet") : undefined });
        return false;
      } finally {
        setBusy(false);
      }
    },
    [walletClient, push, update, refresh],
  );

  return (
    <Ctx.Provider value={{ run, busy }}>
      {children}
      <div className="fixed bottom-4 right-4 left-4 sm:left-auto z-50 flex flex-col gap-2 sm:w-96" aria-live="polite">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`rounded-md border bg-panel px-3 py-2.5 text-sm shadow-lg ${
              t.kind === "error" ? "border-bad/50" : t.kind === "ok" ? "border-good/40" : "border-line"
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className={`font-medium ${t.kind === "error" ? "text-bad" : t.kind === "ok" ? "text-good" : "text-fg"}`}>{t.title}</div>
                {t.detail && <div className="mt-0.5 break-words font-mono text-xs text-muted">{t.detail}</div>}
                {t.href && (
                  <a href={t.href} target="_blank" rel="noreferrer" className="mt-1 inline-block text-xs text-accent hover:underline">
                    View on Explorer ↗
                  </a>
                )}
              </div>
              {t.kind !== "pending" && (
                <button onClick={() => dismiss(t.id)} className="text-muted hover:text-fg" aria-label="Dismiss">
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
