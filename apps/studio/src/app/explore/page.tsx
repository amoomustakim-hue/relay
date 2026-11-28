"use client";

import Link from "next/link";
import { AccountGate, DataFootnote } from "@/components/AccountGate";
import { HomeView } from "@/components/HomeView";
import { Addr } from "@/components/ui";
import { DEMO_EXECUTION_ACCOUNT } from "@/lib/constants";

export default function ExplorePage() {
  return (
    <>
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-[clamp(2rem,5vw,3rem)] font-bold leading-none tracking-[-0.04em]">A live RELAY account</h1>
          <p className="mt-2 max-w-2xl text-muted">
            Read-only view of a persistent demo account on Solana Devnet. Nothing to sign; every number comes straight from the chain.
          </p>
          <div className="mt-2 text-xs text-muted">
            <Addr value={DEMO_EXECUTION_ACCOUNT} short />
          </div>
        </div>
        <Link href="/signin/?demo=1" className="inline-flex h-11 items-center justify-center rounded-full bg-violet px-5 text-sm font-semibold text-white hover:bg-accent-strong">
          Get your own in 30 seconds →
        </Link>
      </div>
      <AccountGate>
        {(d) =>
          d.account.address.toBase58() === DEMO_EXECUTION_ACCOUNT ? (
            <>
              <HomeView data={d} base="/explore" />
              <DataFootnote data={d} />
            </>
          ) : null
        }
      </AccountGate>
    </>
  );
}
