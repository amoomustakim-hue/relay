"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { PublicKey } from "@solana/web3.js";
import { Mascot } from "@/components/brand";
import { Playground } from "@/components/Playground";
import { Spinner } from "@/components/ui";
import { useRelay } from "@/lib/relay";
import { useSession } from "@/lib/session";
import { detectSandbox, loadBurnerAgent, loadSandbox, SandboxState, setupComplete } from "@/lib/sandbox";
import { errMessage } from "@/lib/format";

export default function AgentPage() {
  const { session } = useSession();
  const { readClient, refresh } = useRelay();
  const rec = useMemo(() => (session ? loadSandbox(new PublicKey(session.owner)) : null), [session]);
  const agentKp = useMemo(() => (rec ? loadBurnerAgent(rec.executionAccount) : null), [rec]);
  const [state, setState] = useState<SandboxState | null>(null);
  const [error, setError] = useState<string | null>(null);

  const detect = useCallback(async () => {
    if (!rec) return;
    try {
      setState(await detectSandbox(readClient, rec));
    } catch (e) {
      setError(errMessage(e));
    }
  }, [rec, readClient]);
  useEffect(() => {
    void detect();
  }, [detect]);

  return (
    <>
      <div className="mb-6">
        <h1 className="font-display text-[clamp(2rem,5vw,3rem)] font-bold leading-none tracking-[-0.04em]">Agent playground</h1>
        <p className="mt-2 max-w-2xl text-muted">Act as your AI agent and try to spend. The Solana program applies your rules to every payment: some go through, some need you, some are refused on-chain.</p>
      </div>
      {!rec || !agentKp ? (
        <div className="rounded-[36px] bg-panel p-10 text-center ring-1 ring-line">
          <Mascot size={72} mood="calm" className="mx-auto" />
          <p className="mt-3 font-display text-xl font-bold">{rec ? "The agent key isn't in this browser" : "Set up your account first"}</p>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted">
            {rec ? "The agent's key is stored only in the browser that created it. Sign in there, or set up a fresh account." : "It takes about 20 seconds and creates a test token, your account and an agent."}
          </p>
          <Link href="/onboarding/" className="mt-5 inline-flex h-11 items-center rounded-full bg-navy px-5 text-sm font-semibold text-white">
            Set up my account
          </Link>
        </div>
      ) : error ? (
        <div className="rounded-[24px] bg-bad/10 px-5 py-4 text-sm text-bad">{error}</div>
      ) : !state ? (
        <div className="flex items-center gap-2 text-sm text-muted">
          <Spinner /> Reading your agent from Devnet…
        </div>
      ) : !setupComplete(state) ? (
        <div className="rounded-[24px] bg-sun-soft px-5 py-4 text-sm">
          Setup isn&apos;t finished.{" "}
          <Link href="/onboarding/" className="font-semibold underline">
            Finish setting up
          </Link>
        </div>
      ) : (
        <Playground
          rec={rec}
          agentKp={agentKp}
          revoked={state.agentStatus === "revoked"}
          onChanged={async () => {
            await Promise.all([detect(), refresh()]);
          }}
        />
      )}
    </>
  );
}
