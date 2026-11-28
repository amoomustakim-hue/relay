"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useConnection } from "@solana/wallet-adapter-react";
import { LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import { explorerTx } from "@relay-protocol/sdk";
import { DevnetPill, Mascot, Wordmark } from "@/components/brand";
import { cx, Spinner } from "@/components/ui";
import { useRelay } from "@/lib/relay";
import { useSession } from "@/lib/session";
import { requestDemoFunds } from "@/lib/demo";
import { errMessage } from "@/lib/format";
import {
  detectSandbox,
  DEVNET_GENESIS,
  loadSandbox,
  MIN_OWNER_SOL,
  newSandbox,
  planSetup,
  SandboxTxError,
  sendGroups,
  SetupGroup,
  setupComplete,
} from "@/lib/sandbox";

const FAUCET = "https://faucet.solana.com";

type StepState = "todo" | "active" | "done" | "error";

const REVIEW = [
  "Create a test token called dUSDC (Devnet only, no value) and mint 1,000 to you",
  "Create your Execution Account, the on-chain vault your agent spends from",
  "Deposit the 1,000 dUSDC into it",
  "Create an agent with its own key, kept in this browser, plus a little test SOL for its fees",
  "Give it rules: $50 per payment, $100 per day, owner approval up to $500",
  "Approve one supplier wallet the agent may pay",
];

export default function OnboardingPage() {
  const router = useRouter();
  const { connection } = useConnection();
  const { session, hydrated } = useSession();
  const { readClient, signer, select } = useRelay();
  const [devnet, setDevnet] = useState<boolean | null>(null);
  const [sol, setSol] = useState<number | null>(null);
  const [plan, setPlan] = useState<SetupGroup[] | null>(null);
  const [progress, setProgress] = useState<Record<number, { status: string; signature?: string }>>({});
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<{ message: string; signature?: string } | null>(null);
  const [checking, setChecking] = useState(true);
  const autoRan = useRef(false);

  const owner = session ? new PublicKey(session.owner) : null;

  useEffect(() => {
    if (hydrated && !session) router.replace("/signin/?next=%2Fapp%2F");
  }, [hydrated, session, router]);

  useEffect(() => {
    connection
      .getGenesisHash()
      .then((g) => setDevnet(g === DEVNET_GENESIS))
      .catch(() => setDevnet(false));
  }, [connection]);

  const refreshSol = useCallback(async () => {
    if (!owner) return;
    setSol((await connection.getBalance(owner, "confirmed").catch(() => 0)) / LAMPORTS_PER_SOL);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connection, session?.owner]);
  useEffect(() => {
    void refreshSol();
  }, [refreshSol]);
  // Wallet path: re-check the balance while the user visits the faucet.
  useEffect(() => {
    if (sol === null || sol >= MIN_OWNER_SOL) return;
    const t = setInterval(() => void refreshSol(), 5000);
    return () => clearInterval(t);
  }, [sol, refreshSol]);

  // Already set up? Go straight to the app. Otherwise show what is still to do.
  useEffect(() => {
    if (!owner) return;
    let cancelled = false;
    (async () => {
      const rec = loadSandbox(owner);
      if (rec) {
        const st = await detectSandbox(readClient, rec);
        if (cancelled) return;
        if (setupComplete(st)) {
          select(rec.executionAccount);
          router.replace("/app/");
          return;
        }
        setPlan(await planSetup(readClient, rec, st));
      }
      if (!cancelled) setChecking(false);
    })().catch((e) => {
      if (!cancelled) {
        setError({ message: errMessage(e) });
        setChecking(false);
      }
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.owner, readClient]);

  const run = useCallback(async () => {
    if (!owner || !signer || running) return;
    setRunning(true);
    setError(null);
    setProgress({});
    try {
      const rec = loadSandbox(owner) ?? (await newSandbox(readClient, owner));
      const st = await detectSandbox(readClient, rec);
      const groups = await planSetup(readClient, rec, st);
      setPlan(groups);
      if (groups.length)
        await sendGroups(readClient.connection, signer, groups, (p) => setProgress((prev) => ({ ...prev, [p.group]: { status: p.status, signature: p.signature } })));
      select(rec.executionAccount);
      router.push("/app/");
    } catch (e) {
      console.error("[relay onboarding]", e);
      if (e instanceof SandboxTxError) setError({ message: `Step ${e.group + 1} failed: ${e.info.name}: ${e.info.message}`, signature: e.signature });
      else setError({ message: errMessage(e) });
    } finally {
      setRunning(false);
      void refreshSol();
    }
  }, [owner, signer, running, readClient, select, router, refreshSol]);

  const isDemo = session?.kind === "demo";
  const funded = sol !== null && sol >= MIN_OWNER_SOL;
  const ready = devnet === true && funded && !checking;

  // Demo path: no popups, so set up automatically once checks pass.
  useEffect(() => {
    if (isDemo && ready && signer && !autoRan.current) {
      autoRan.current = true;
      void run();
    }
  }, [isDemo, ready, signer, run]);

  const s1: StepState = devnet === null ? "active" : devnet ? "done" : "error";
  const s2: StepState = s1 !== "done" ? "todo" : sol === null ? "active" : funded ? "done" : "error";
  const s3: StepState = s2 !== "done" ? "todo" : running ? "active" : error ? "error" : "active";

  return (
    <div className="min-h-screen bg-bg">
      <div className="bg-violet pb-28">
        <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
          <Wordmark tone="light" />
          <DevnetPill tone="light" />
        </header>
        <div className="mx-auto flex max-w-3xl flex-col items-center px-4 pt-6 text-center text-white">
          <Mascot size={88} mood={error ? "sad" : running ? "wow" : "happy"} className="float" />
          <h1 className="mt-4 font-display text-[clamp(2rem,6vw,3.25rem)] font-bold leading-[1.03] tracking-[-0.04em]">Let&apos;s set up your agent&apos;s budget</h1>
          <p className="mt-3 max-w-lg text-white/80">
            {isDemo ? "Your demo account signs everything itself. No pop-ups; this takes about 20 seconds." : "Your wallet will ask you to approve once or twice. Everything happens on Solana Devnet."}
          </p>
        </div>
      </div>

      <main className="relative z-10 mx-auto -mt-20 max-w-3xl space-y-4 px-4 pb-16">
        <Step n={1} title="Solana Devnet" state={s1}>
          {devnet === false && <p className="text-sm text-bad">The RPC in Settings isn&apos;t Devnet. Reset it to https://api.devnet.solana.com.</p>}
          {devnet && <p className="text-sm text-muted">Connected to Devnet. Nothing here uses real money.</p>}
        </Step>

        <Step n={2} title="Test SOL for fees" state={s2}>
          <p className="text-sm text-muted">
            Balance: <span className="font-mono text-fg">{sol === null ? "…" : `${sol.toFixed(3)} SOL`}</span> (need about {MIN_OWNER_SOL}).
          </p>
          {sol !== null && !funded && (
            <div className="mt-3 rounded-2xl bg-sun-soft p-4 text-sm">
              {isDemo ? (
                <>
                  Your demo wallet is low on test SOL.{" "}
                  <button
                    className="font-semibold underline"
                    onClick={async () => {
                      const r = owner ? await requestDemoFunds(owner) : null;
                      if (r?.status !== "funded") setError({ message: r?.status === "rate_limited" ? "The demo faucet is rate limited. Try again shortly." : "The demo faucet is unavailable on this deployment." });
                      void refreshSol();
                    }}
                  >
                    Request more
                  </button>
                </>
              ) : (
                <>
                  Get free Devnet SOL at{" "}
                  <a className="font-semibold underline" href={FAUCET} target="_blank" rel="noreferrer">
                    faucet.solana.com
                  </a>{" "}
                  for <span className="break-all font-mono text-xs">{session?.owner}</span> (pick Devnet). This page checks again every few seconds.
                </>
              )}
            </div>
          )}
        </Step>

        <Step n={3} title="Review & set up your account" state={s3}>
          <ul className="space-y-2">
            {REVIEW.map((r) => (
              <li key={r} className="flex gap-3 text-[14.5px] leading-snug">
                <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-accent" />
                {r}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-muted">Total cost is roughly 0.05 test SOL in rent and fees. Steps that already exist on-chain are skipped, so you can safely retry.</p>

          {plan && plan.length > 0 && Object.keys(progress).length > 0 && (
            <ol className="mt-4 space-y-2">
              {plan.map((g, i) => {
                const p = progress[i];
                return (
                  <li key={i} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-panel2 px-4 py-3 text-sm">
                    <span className="font-medium">{g.title}</span>
                    <span className="flex items-center gap-2 text-xs font-semibold">
                      {p?.status === "sending" && <Spinner />}
                      <span className={cx(p?.status === "confirmed" ? "text-good" : p?.status === "failed" ? "text-bad" : "text-muted")}>
                        {p?.status === "signing" ? (isDemo ? "signing" : "approve in wallet") : p?.status ?? "waiting"}
                      </span>
                      {p?.signature && (
                        <a href={explorerTx(p.signature)} target="_blank" rel="noreferrer" className="text-accent underline">
                          tx ↗
                        </a>
                      )}
                    </span>
                  </li>
                );
              })}
            </ol>
          )}

          {error && (
            <div className="mt-4 rounded-2xl bg-bad/10 px-4 py-3 text-sm text-bad">
              {error.message}
              {error.signature && (
                <a href={explorerTx(error.signature)} target="_blank" rel="noreferrer" className="ml-2 font-semibold underline">
                  View transaction ↗
                </a>
              )}
            </div>
          )}

          {!signer && session?.kind === "wallet" && <p className="mt-4 text-sm text-warn">Connect the wallet you signed in with to continue.</p>}

          <button
            onClick={() => void run()}
            disabled={!ready || !signer || running}
            className="mt-5 inline-flex h-12 items-center justify-center gap-2 rounded-full bg-navy px-7 text-[15px] font-semibold text-white transition hover:bg-navy2 disabled:opacity-40"
          >
            {running ? (
              <>
                <Spinner /> Setting up…
              </>
            ) : error ? (
              "Try again"
            ) : (
              "Set up my account"
            )}
          </button>
        </Step>
      </main>
    </div>
  );
}

function Step({ n, title, state, children }: { n: number; title: string; state: StepState; children: React.ReactNode }) {
  return (
    <section className={cx("rounded-[28px] bg-panel p-6 shadow-[0_1px_2px_rgba(18,19,28,0.05)]", state === "todo" && "opacity-55")}>
      <div className="flex items-center gap-3">
        <span
          className={cx(
            "grid h-8 w-8 place-items-center rounded-full font-display text-sm font-bold",
            state === "done" ? "bg-good text-white" : state === "error" ? "bg-bad text-white" : state === "active" ? "bg-sun text-navy" : "bg-panel2 text-muted",
          )}
        >
          {state === "done" ? "✓" : n}
        </span>
        <h2 className="font-display text-xl font-bold tracking-tight">{title}</h2>
      </div>
      {state !== "todo" && <div className="mt-3 pl-11">{children}</div>}
    </section>
  );
}
