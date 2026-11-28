"use client";

import Link from "next/link";
import { AccountGate, DataFootnote } from "@/components/AccountGate";
import { HomeView } from "@/components/HomeView";
import { useSession } from "@/lib/session";

export default function AppHome() {
  const { session } = useSession();
  return (
    <>
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-[clamp(2rem,5vw,3rem)] font-bold leading-none tracking-[-0.04em]">Your agent&apos;s budget</h1>
          <p className="mt-2 text-muted">{session?.kind === "demo" ? "Demo account on Solana Devnet." : "Your Execution Account on Solana Devnet."}</p>
        </div>
        <Link href="/app/agent/" className="inline-flex h-11 items-center justify-center rounded-full bg-navy px-5 text-sm font-semibold text-white hover:bg-navy2">
          Open the agent playground →
        </Link>
      </div>
      <AccountGate>
        {(d) => (
          <>
            <HomeView data={d} />
            <DataFootnote data={d} />
          </>
        )}
      </AccountGate>
    </>
  );
}
