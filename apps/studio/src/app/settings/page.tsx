"use client";

import { useEffect, useState } from "react";
import { Button, Card, Field, monoInputCls, Notice, PageHeader } from "@/components/ui";
import { useSettings } from "@/lib/settings";
import { useRelay } from "@/lib/relay";
import { DEFAULT_RPC_URL } from "@/lib/constants";

function validUrl(s: string): boolean {
  if (!s.trim()) return true;
  try {
    const u = new URL(s.trim());
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

export default function SettingsPage() {
  const s = useSettings();
  const { readClient } = useRelay();
  const [rpc, setRpc] = useState(s.rpcUrl);
  const [runtime, setRuntime] = useState(s.runtimeUrl);
  const [saved, setSaved] = useState(false);
  const [probe, setProbe] = useState<string | null>(null);

  useEffect(() => {
    setRpc(s.rpcUrl);
    setRuntime(s.runtimeUrl);
  }, [s.rpcUrl, s.runtimeUrl, s.hydrated]);

  const ok = validUrl(rpc) && validUrl(runtime);

  return (
    <>
      <PageHeader title="Settings" subtitle="Stored in this browser only (localStorage)." />
      <Card>
        <form
          className="space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            if (!ok) return;
            s.setRpcUrl(rpc);
            s.setRuntimeUrl(runtime);
            setSaved(true);
            setTimeout(() => setSaved(false), 1500);
          }}
        >
          <Field label="Solana RPC URL" hint={`Must point at Devnet: the Studio targets the RELAY Core Devnet deployment. Default ${DEFAULT_RPC_URL}`} error={!validUrl(rpc) ? "Invalid URL" : null}>
            <input className={monoInputCls} value={rpc} onChange={(e) => setRpc(e.target.value)} spellCheck={false} />
          </Field>
          <Field
            label="RELAY Runtime API URL (optional)"
            hint="Indexer that records rejected attempts, which Solana does not store. Leave empty if you are not running one."
            error={!validUrl(runtime) ? "Invalid URL" : null}
          >
            <input className={monoInputCls} value={runtime} onChange={(e) => setRuntime(e.target.value)} placeholder="https://runtime.example.com" spellCheck={false} />
          </Field>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" variant="primary" disabled={!ok}>
              Save
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                s.reset();
                setProbe(null);
              }}
            >
              Reset to defaults
            </Button>
            <Button
              variant="ghost"
              onClick={async () => {
                setProbe("checking…");
                try {
                  const [v, genesis] = await Promise.all([readClient.connection.getVersion(), readClient.connection.getGenesisHash()]);
                  // Devnet genesis hash.
                  const devnet = genesis === "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";
                  setProbe(`${s.rpcUrl} · solana-core ${v["solana-core"]} · ${devnet ? "Devnet" : `NOT Devnet (genesis ${genesis.slice(0, 8)}…)`}`);
                } catch (e) {
                  setProbe(`Failed: ${e instanceof Error ? e.message : String(e)}`);
                }
              }}
            >
              Test current RPC
            </Button>
            {saved && <span className="text-xs text-good">Saved</span>}
          </div>
          {probe && <Notice tone={probe.includes("NOT") || probe.startsWith("Failed") ? "warn" : "info"}>{probe}</Notice>}
        </form>
      </Card>
    </>
  );
}
