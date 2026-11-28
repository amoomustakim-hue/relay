"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { PublicKey } from "@solana/web3.js";
import { useWallet } from "@solana/wallet-adapter-react";
import { useRelay } from "@/lib/relay";
import { useSession } from "@/lib/session";
import { loadSandbox } from "@/lib/sandbox";
import { shortAddr } from "@/lib/format";
import { DEMO_EXECUTION_ACCOUNT } from "@/lib/constants";
import { DevnetPill, Pill, Wordmark } from "./brand";
import { cx, Spinner } from "./ui";

const WalletMultiButton = dynamic(() => import("@solana/wallet-adapter-react-ui").then((m) => m.WalletMultiButton), {
  ssr: false,
  loading: () => <div className="h-9 w-32 rounded-full bg-panel2" />,
});

const APP_NAV = [
  { href: "/app/", label: "Home" },
  { href: "/app/agent/", label: "Agent" },
  { href: "/app/approvals/", label: "Approvals" },
  { href: "/app/activity/", label: "Activity" },
  { href: "/app/settings/", label: "Settings" },
  { href: "/app/developer/", label: "Developer" },
  { href: "/app/advanced/accounts/", label: "Advanced", match: "/app/advanced/" },
];

function norm(p: string) {
  return p.endsWith("/") ? p : `${p}/`;
}

function NavLink({ href, label, active }: { href: string; label: string; active: boolean }) {
  return (
    <Link
      href={href}
      className={cx("whitespace-nowrap rounded-full px-3.5 py-1.5 text-[13.5px] font-semibold transition-colors", active ? "bg-navy text-white" : "text-muted hover:bg-panel2 hover:text-fg")}
    >
      {label}
    </Link>
  );
}

/** Signed-in area: route guard, account chip, nav. */
function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = norm(usePathname() ?? "/");
  const router = useRouter();
  const { session, hydrated, signOut } = useSession();
  const { select, walletKey } = useRelay();
  const wallet = useWallet();
  const [menu, setMenu] = useState(false);

  useEffect(() => {
    if (hydrated && !session) router.replace(`/signin/?next=${encodeURIComponent(pathname)}`);
  }, [hydrated, session, pathname, router]);

  // The signed-in owner's sandbox account is the selected account everywhere in /app.
  useEffect(() => {
    if (!session) return;
    const rec = loadSandbox(new PublicKey(session.owner));
    // Advanced pages may pick other accounts this owner holds; otherwise default to the sandbox.
    if (rec) select(rec.executionAccount);
    else select(null);
  }, [session, select]);

  if (!hydrated || !session)
    return (
      <div className="grid min-h-screen place-items-center bg-bg text-sm text-muted">
        <span className="flex items-center gap-2">
          <Spinner /> Checking your session…
        </span>
      </div>
    );

  const walletMismatch = session.kind === "wallet" && (!wallet.publicKey || wallet.publicKey.toBase58() !== session.owner);
  const subtitle = session.kind === "demo" ? "Demo account" : shortAddr(session.owner, 4);

  return (
    <div className="min-h-screen bg-bg">
      <header className="sticky top-0 z-30 border-b border-line bg-bg/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3 sm:px-6">
          <Wordmark href="/app/" />
          <nav className="no-scrollbar ml-4 hidden items-center gap-1 overflow-x-auto lg:flex" aria-label="App">
            {APP_NAV.map((n) => (
              <NavLink key={n.href} href={n.href} label={n.label} active={n.href === "/app/" ? pathname === "/app/" : pathname.startsWith(n.match ?? n.href)} />
            ))}
          </nav>
          <div className="relative ml-auto flex items-center gap-2">
            <button
              onClick={() => setMenu((m) => !m)}
              className="flex items-center gap-2 rounded-full border border-line bg-panel py-1 pl-1 pr-3 text-[13px] font-semibold hover:bg-panel2"
              aria-expanded={menu}
              aria-haspopup="menu"
            >
              <span className={cx("grid h-7 w-7 place-items-center rounded-full text-[11px] font-bold", session.kind === "demo" ? "bg-sun text-navy" : "bg-violet text-white")}>
                {session.kind === "demo" ? "D" : session.owner.slice(0, 2)}
              </span>
              <span className="hidden sm:inline">{subtitle}</span>
              <DevnetPill />
            </button>
            {menu && (
              <div role="menu" className="absolute right-0 top-11 z-40 w-64 rounded-3xl border border-line bg-panel p-2 shadow-xl" onMouseLeave={() => setMenu(false)}>
                <div className="px-3 py-2 text-xs text-muted">
                  {session.kind === "demo" ? "Demo owner key stored in this browser (Devnet only)." : "Signed in with your wallet."}
                  <div className="mt-1 break-all font-mono text-[11px] text-fg">{session.owner}</div>
                </div>
                <Link href="/app/settings/" className="block rounded-2xl px-3 py-2 text-sm font-medium hover:bg-panel2" onClick={() => setMenu(false)}>
                  Settings
                </Link>
                <button
                  className="block w-full rounded-2xl px-3 py-2 text-left text-sm font-medium text-bad hover:bg-panel2"
                  onClick={() => {
                    signOut();
                    router.replace("/signin/");
                  }}
                >
                  Sign out
                </button>
              </div>
            )}
          </div>
        </div>
        <nav className="no-scrollbar flex gap-1 overflow-x-auto px-3 pb-2.5 lg:hidden" aria-label="App (mobile)">
          {APP_NAV.map((n) => (
            <NavLink key={n.href} href={n.href} label={n.label} active={n.href === "/app/" ? pathname === "/app/" : pathname.startsWith(n.match ?? n.href)} />
          ))}
        </nav>
      </header>
      {walletMismatch && (
        <div className="border-b border-line bg-sun-soft">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-sm sm:px-6">
            <span>
              Reconnect the wallet you signed in with (<span className="font-mono">{shortAddr(session.owner, 4)}</span>) to sign. Until then everything is read-only.
              {walletKey && <span className="text-muted"> Connected: {shortAddr(walletKey.toBase58(), 4)}</span>}
            </span>
            <WalletMultiButton />
          </div>
        </div>
      )}
      <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">{children}</main>
      <footer className="mx-auto max-w-6xl px-4 pb-10 text-xs text-faint sm:px-6">RELAY Studio · Devnet only · Not audited · Apache-2.0</footer>
    </div>
  );
}

/** Read-only explore view of the persistent demo account. */
function ExploreShell({ children }: { children: React.ReactNode }) {
  const { select } = useRelay();
  useEffect(() => select(DEMO_EXECUTION_ACCOUNT), [select]);
  return (
    <div className="min-h-screen bg-bg">
      <header className="sticky top-0 z-30 border-b border-line bg-bg/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3 sm:px-6">
          <Wordmark />
          <span className="hidden rounded-full bg-violet-soft px-3 py-1 text-xs font-semibold text-accent sm:inline">Read-only demo</span>
          <div className="ml-auto flex items-center gap-2">
            <DevnetPill />
            <Pill href="/signin/" className="h-9 px-4 text-[13px]">
              Sign in
            </Pill>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">{children}</main>
    </div>
  );
}

export function Shell({ children }: { children: React.ReactNode }) {
  const p = norm(usePathname() ?? "/");
  if (p.startsWith("/app/")) return <AppShell>{children}</AppShell>;
  if (p.startsWith("/explore/")) return <ExploreShell>{children}</ExploreShell>;
  // Landing, sign-in, onboarding and redirect stubs bring their own chrome.
  return <>{children}</>;
}
