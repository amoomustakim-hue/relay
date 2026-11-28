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
      <Empty title="You don't have an account yet">
        <Link href="/onboarding/" className="font-semibold text-accent hover:underline">
          Set up your account
        </Link>{" "}
        (about 20 seconds), pick one under{" "}
        <Link href="/app/advanced/accounts/" className="font-semibold text-accent hover:underline">
          Advanced
        </Link>
        , or{" "}
        <Link href="/explore/" className="font-semibold text-accent hover:underline">
          look at the read-only demo
        </Link>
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
