"use client";

import Link from "next/link";
import { AccountData, useRelay } from "@/lib/relay";
import { DEMO_EXECUTION_ACCOUNT } from "@/lib/constants";
import { Button, Empty, Notice, Spinner } from "./ui";

/** Renders children only once the selected Execution Account's on-chain data is loaded. */
export function AccountGate({ children }: { children: (data: AccountData) => React.ReactNode }) {
  const { selected, data, loading, error, select, refresh } = useRelay();
  if (!selected)
    return (
      <Empty title="No Execution Account selected">
        Pick one on <Link href="/accounts/" className="text-accent hover:underline">Execution Accounts</Link>, paste an address into Inspect, or{" "}
        <button className="text-accent hover:underline" onClick={() => select(DEMO_EXECUTION_ACCOUNT)}>
          load the Devnet demo account
        </button>
        .
      </Empty>
    );
  if (error && !data)
    return (
      <div className="space-y-3">
        <Notice tone="bad">
          <span className="font-mono text-xs">{selected}</span>: {error}
        </Notice>
        <div className="flex gap-2">
          <Button size="sm" onClick={() => void refresh()}>
            Retry
          </Button>
          <Button size="sm" variant="ghost" onClick={() => select(DEMO_EXECUTION_ACCOUNT)}>
            Load demo account
          </Button>
        </div>
      </div>
    );
  if (!data || (loading && data.account.address.toBase58() !== selected))
    return (
      <div className="flex items-center gap-2 py-10 text-sm text-muted">
        <Spinner /> Reading account from Devnet…
      </div>
    );
  return <>{children(data)}</>;
}

export function DataFootnote({ data }: { data: AccountData }) {
  const { loading, refresh } = useRelay();
  return (
    <div className="mt-8 flex flex-wrap items-center gap-2 text-xs text-faint">
      <span>Devnet data · read at {new Date(data.fetchedAt).toLocaleTimeString()}</span>
      <button onClick={() => void refresh()} disabled={loading} className="text-accent hover:underline disabled:opacity-50">
        {loading ? "refreshing…" : "refresh"}
      </button>
    </div>
  );
}
