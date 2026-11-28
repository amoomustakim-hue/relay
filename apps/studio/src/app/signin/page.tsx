"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { LAMPORTS_PER_SOL } from "@solana/web3.js";
import { DevnetPill, Mascot, Wordmark } from "@/components/brand";
import { Spinner } from "@/components/ui";
import { buildSignInMessage, loadDemoOwner, loadOrCreateDemoOwner, randomNonce, useSession, WALLET_TTL_MS } from "@/lib/session";
import { DEMO_MIN_LAMPORTS, requestDemoFunds, waitForBalance } from "@/lib/demo";
import { errMessage } from "@/lib/format";

type Phase =
  | { k: "idle" }
  | { k: "demo"; step: string }
  | { k: "wallet"; step: string }
  | { k: "error"; title: string; body: string; offerWallet?: boolean };

function safeNext(raw: string | null): string | null {
  return raw && raw.startsWith("/app/") ? raw : null;
}

export default function SignInPage() {
  const router = useRouter();
  const { connection } = useConnection();
  const wallet = useWallet();
  const { setVisible } = useWalletModal();
  const { session, hydrated, startDemoSession, startWalletSession } = useSession();
  const [phase, setPhase] = useState<Phase>({ k: "idle" });
  const [next, setNext] = useState<string | null>(null);
  const wantWallet = useRef(false);
  const autoDemo = useRef(false);

  const go = useCallback((dest?: string | null) => router.push(dest ?? next ?? "/onboarding/"), [router, next]);

  // ---------------------------------------------------------------- demo
  const demo = useCallback(async () => {
    try {
      setPhase({ k: "demo", step: "Creating a throwaway Devnet wallet in this browser…" });
      const owner = loadOrCreateDemoOwner();
      const bal = await connection.getBalance(owner.publicKey, "confirmed").catch(() => 0);
      if (bal < DEMO_MIN_LAMPORTS) {
        setPhase({ k: "demo", step: "Requesting free test SOL…" });
        const r = await requestDemoFunds(owner.publicKey);
        if (r.status === "rate_limited") {
          setPhase({ k: "error", title: "Too many demo sign-ins right now", body: `The demo faucet is rate limited. Try again in about ${Math.ceil(r.retryAfter / 60)} minute(s), or connect your own Devnet wallet.`, offerWallet: true });
          return;
        }
        if (r.status === "unavailable") {
          setPhase({ k: "error", title: "The instant demo isn't available here", body: "This deployment has no demo faucet. Connect a Phantom or Solflare wallet on Devnet instead, or look around the read-only demo.", offerWallet: true });
          return;
        }
        setPhase({ k: "demo", step: "Waiting for the test SOL to land on Devnet…" });
        await waitForBalance(connection, owner.publicKey, DEMO_MIN_LAMPORTS, 45_000, (l) =>
          setPhase({ k: "demo", step: `Waiting for the test SOL to land on Devnet… (${(l / LAMPORTS_PER_SOL).toFixed(3)} SOL)` }),
        );
      }
      startDemoSession(owner);
      go();
    } catch (e) {
      setPhase({ k: "error", title: "Demo sign-in failed", body: errMessage(e), offerWallet: true });
    }
  }, [connection, startDemoSession, go]);

  // ---------------------------------------------------------------- wallet (SIWS-style message)
  const signWithWallet = useCallback(async () => {
    const pk = wallet.publicKey;
    if (!pk) return;
    if (!wallet.signMessage) {
      setPhase({ k: "error", title: "This wallet can't sign messages", body: "Use Phantom or Solflare, or try the demo account." });
      return;
    }
    try {
      setPhase({ k: "wallet", step: "Check your wallet: sign the sign-in message." });
      const issuedAt = new Date();
      const expiresAt = new Date(issuedAt.getTime() + WALLET_TTL_MS);
      const nonce = randomNonce();
      const message = buildSignInMessage(pk.toBase58(), window.location.origin, nonce, issuedAt, expiresAt);
      const signature = await wallet.signMessage(new TextEncoder().encode(message));
      startWalletSession({ owner: pk.toBase58(), message, signature, nonce, issuedAt, expiresAt });
      go();
    } catch (e) {
      setPhase({ k: "error", title: "Sign-in cancelled", body: errMessage(e) });
    }
  }, [wallet, startWalletSession, go]);

  const connectWallet = () => {
    wantWallet.current = true;
    if (wallet.connected) void signWithWallet();
    else setVisible(true);
  };
  useEffect(() => {
    if (wantWallet.current && wallet.connected && wallet.publicKey) {
      wantWallet.current = false;
      void signWithWallet();
    }
  }, [wallet.connected, wallet.publicKey, signWithWallet]);

  // ---------------------------------------------------------------- query params
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    setNext(safeNext(q.get("next")));
    if (q.get("demo") === "1" && !autoDemo.current) {
      autoDemo.current = true;
      void demo();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const busy = phase.k === "demo" || phase.k === "wallet";
  const hasDemoKey = hydrated && !!loadDemoOwner();

  return (
    <div className="relative min-h-screen overflow-hidden bg-violet">
      <header className="relative z-10 mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
        <Wordmark tone="light" />
        <DevnetPill tone="light" />
      </header>
      {/* soft decorative shapes */}
      <div className="pointer-events-none absolute -left-24 top-40 h-72 w-72 rounded-full bg-white/10" />
      <div className="pointer-events-none absolute -right-20 bottom-10 h-80 w-80 rounded-[80px] bg-sun/90 rotate-12" />

      <main className="relative z-10 mx-auto flex max-w-6xl flex-col items-center px-4 pb-16 pt-4 sm:px-6">
        <Mascot size={104} mood={phase.k === "error" ? "sad" : busy ? "wow" : "happy"} className="float" />
        <div className="rise mt-4 w-full max-w-[440px] rounded-[36px] bg-panel p-7 shadow-[0_30px_80px_-30px_rgba(18,19,28,0.5)] sm:p-9">
          <h1 className="text-center font-display text-[32px] font-bold leading-tight tracking-[-0.035em]">Sign in to RELAY</h1>
          <p className="mt-1.5 text-center text-sm text-muted">Give your AI a budget. Not your keys.</p>

          {session && phase.k === "idle" && (
            <div className="mt-5 rounded-2xl bg-panel2 px-4 py-3 text-sm">
              You&apos;re already signed in{session.kind === "demo" ? " with the demo account" : ""}.{" "}
              <Link href={next ?? "/app/"} className="font-semibold text-accent underline">
                Continue
              </Link>
            </div>
          )}

          <button
            onClick={() => void demo()}
            disabled={busy}
            className="mt-6 flex w-full flex-col items-center justify-center rounded-[22px] bg-violet px-5 py-3.5 text-white transition hover:bg-accent-strong disabled:opacity-60"
          >
            <span className="text-[15px] font-semibold">{hasDemoKey ? "Continue with your demo account" : "Continue with demo account"}</span>
            <span className="mt-0.5 text-[12px] leading-snug text-white/80">Instant. A throwaway Devnet wallet is created in this browser and funded with free test SOL.</span>
          </button>

          <div className="my-5 flex items-center gap-3 text-xs font-medium text-faint">
            <span className="h-px flex-1 bg-line" /> or <span className="h-px flex-1 bg-line" />
          </div>

          <button
            onClick={connectWallet}
            disabled={busy}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-navy text-[15px] font-semibold text-white transition hover:bg-navy2 disabled:opacity-60"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <rect x="3" y="6" width="18" height="13" rx="3" />
              <path d="M16 12.5h2" strokeLinecap="round" />
              <path d="M6 6V5a2 2 0 0 1 2-2h8" />
            </svg>
            {wallet.connected && wallet.publicKey ? `Sign in as ${wallet.publicKey.toBase58().slice(0, 4)}…${wallet.publicKey.toBase58().slice(-4)}` : "Connect a Solana wallet"}
          </button>
          <p className="mt-2 text-center text-[11.5px] text-faint">Phantom or Solflare, set to Devnet.</p>

          {busy && (
            <div className="mt-5 flex items-center gap-2.5 rounded-2xl bg-panel2 px-4 py-3 text-sm">
              <Spinner /> {phase.step}
            </div>
          )}
          {phase.k === "error" && (
            <div className="mt-5 rounded-2xl bg-sun-soft px-4 py-3 text-sm">
              <div className="font-semibold">{phase.title}</div>
              <p className="mt-0.5 text-muted">{phase.body}</p>
              <div className="mt-2 flex flex-wrap gap-3 text-[13px] font-semibold">
                {phase.offerWallet && (
                  <button className="text-accent underline" onClick={connectWallet}>
                    Connect a wallet
                  </button>
                )}
                <Link href="/explore/" className="text-accent underline">
                  Read-only demo
                </Link>
              </div>
            </div>
          )}

          <p className="mt-6 text-center text-[12px] leading-relaxed text-muted">Signing in costs nothing and moves no funds. RELAY never sees your keys.</p>
          <div className="mt-3 text-center">
            <Link href="/explore/" className="text-[13px] font-semibold text-fg/70 underline-offset-4 hover:text-fg hover:underline">
              Just look around (read-only demo) →
            </Link>
          </div>
        </div>
        <p className="mt-6 text-center text-xs text-white/75">Devnet only · Not audited · Test SOL has no value</p>
      </main>
    </div>
  );
}
