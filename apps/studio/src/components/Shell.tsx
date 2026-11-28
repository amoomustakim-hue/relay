"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { useRelay } from "@/lib/relay";
import { DEMO_EXECUTION_ACCOUNT, GITHUB_URL } from "@/lib/constants";
import { parsePubkey, shortAddr } from "@/lib/format";
import { Badge, cx, monoInputCls, Button, Spinner } from "./ui";

const WalletMultiButton = dynamic(() => import("@solana/wallet-adapter-react-ui").then((m) => m.WalletMultiButton), {
  ssr: false,
  loading: () => <div className="h-[34px] w-[120px] rounded-md border border-line2 bg-panel2" />,
});

const NAV: { href: string; label: string; group?: string }[] = [
  { href: "/overview/", label: "Overview", group: "Account" },
  { href: "/accounts/", label: "Execution Accounts" },
  { href: "/agents/", label: "Agents" },
  { href: "/requests/", label: "Requests" },
  { href: "/transactions/", label: "Transactions" },
  { href: "/try/", label: "Try on Devnet", group: "Protocol" },
  { href: "/adapters/", label: "Adapters" },
  { href: "/developer/", label: "Developer" },
  { href: "/settings/", label: "Settings" },
];

function isActive(pathname: string, href: string) {
  const p = pathname.endsWith("/") ? pathname : `${pathname}/`;
  return href === "/" ? p === "/" : p.startsWith(href);
}

function RoleBadge() {
  const { role, data } = useRelay();
  if (!data) return null;
  if (role.isOwner) return <Badge tone="accent">owner</Badge>;
  if (role.isGuardian) return <Badge tone="warn">guardian</Badge>;
  return <Badge>read-only</Badge>;
}

function InspectBar() {
  const { selected, select, loading, data, error } = useRelay();
  const [value, setValue] = useState("");
  const [bad, setBad] = useState(false);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const v = value.trim() || DEMO_EXECUTION_ACCOUNT;
    if (!parsePubkey(v)) {
      setBad(true);
      return;
    }
    setBad(false);
    select(v);
    setValue("");
  };
  return (
    <div className="flex flex-col gap-2 border-b border-line bg-panel/60 px-4 py-2 md:flex-row md:items-center md:gap-4 lg:px-6">
      <div className="flex min-w-0 items-center gap-2 text-xs">
        <span className="text-faint">Account</span>
        {selected ? (
          <span className="font-mono text-[12.5px] text-fg" title={selected}>
            {shortAddr(selected, 6)}
          </span>
        ) : (
          <span className="text-muted">none selected</span>
        )}
        {loading ? <Spinner /> : error ? <Badge tone="bad">not found</Badge> : data ? (data.account.status === "active" ? <Badge tone="good">active</Badge> : <Badge tone="bad">suspended</Badge>) : null}
        <RoleBadge />
      </div>
      <form onSubmit={submit} className="flex min-w-0 flex-1 gap-2 md:max-w-xl md:ml-auto">
        <input
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={`Inspect any Execution Account (blank = demo ${shortAddr(DEMO_EXECUTION_ACCOUNT)})`}
          className={cx(monoInputCls, "h-8", bad && "border-bad/60")}
          aria-label="Execution Account address to inspect"
          spellCheck={false}
        />
        <Button type="submit" size="sm" className="h-8">
          Inspect
        </Button>
      </form>
    </div>
  );
}

function DevnetBadge() {
  return (
    <span className="inline-flex items-center gap-1.5 rounded border border-warn/40 bg-warn/10 px-1.5 py-0.5 font-mono text-[10.5px] font-semibold tracking-widest text-warn">
      <span className="h-1.5 w-1.5 rounded-full bg-warn" />
      DEVNET
    </span>
  );
}

/** Top-bar layout for the public landing page and the sandbox (no account sidebar). */
function PublicShell({ children, wide }: { children: React.ReactNode; wide: boolean }) {
  const pathname = usePathname() ?? "/";
  const links = [
    { href: "/try/", label: "Try it" },
    { href: "/overview/", label: "Studio" },
    { href: "/developer/", label: "Developers" },
  ];
  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-30 border-b border-line bg-bg/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-2.5 lg:px-6">
          <Link href="/" className="flex items-center gap-2">
            <span className="grid h-6 w-6 place-items-center rounded bg-accent font-mono text-[11px] font-bold text-bg">R</span>
            <span className="text-[15px] font-semibold tracking-tight">RELAY</span>
          </Link>
          <DevnetBadge />
          <nav className="ml-2 hidden items-center gap-1 sm:flex" aria-label="Site">
            {links.map((l) => (
              <Link
                key={l.href}
                href={l.href}
                className={cx("rounded-md px-2.5 py-1.5 text-[13px]", isActive(pathname, l.href) ? "text-fg" : "text-muted hover:text-fg")}
              >
                {l.label}
              </Link>
            ))}
            <a href={GITHUB_URL} target="_blank" rel="noreferrer" className="rounded-md px-2.5 py-1.5 text-[13px] text-muted hover:text-fg">
              GitHub ↗
            </a>
          </nav>
          <div className="ml-auto">
            <WalletMultiButton />
          </div>
        </div>
        <nav className="flex gap-1 overflow-x-auto px-3 pb-2 sm:hidden" aria-label="Site (mobile)">
          {links.map((l) => (
            <Link key={l.href} href={l.href} className="whitespace-nowrap rounded-md px-2.5 py-1 text-[13px] text-muted hover:text-fg">
              {l.label}
            </Link>
          ))}
          <a href={GITHUB_URL} target="_blank" rel="noreferrer" className="whitespace-nowrap rounded-md px-2.5 py-1 text-[13px] text-muted">
            GitHub ↗
          </a>
        </nav>
      </header>
      <main className={cx("mx-auto w-full flex-1 px-4 py-8 lg:px-6", wide ? "max-w-6xl" : "max-w-4xl")}>{children}</main>
      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-1 px-4 py-4 text-xs text-faint lg:px-6">
          <span>RELAY · Apache-2.0</span>
          <span>Devnet only · not audited · no real funds</span>
          <a href={GITHUB_URL} target="_blank" rel="noreferrer" className="hover:text-fg">
            Source ↗
          </a>
        </div>
      </footer>
    </div>
  );
}

export function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? "/";
  const norm = pathname.endsWith("/") ? pathname : `${pathname}/`;
  // The landing page brings its own light-themed chrome (see app/page.tsx).
  if (norm === "/") return <>{children}</>;
  if (norm === "/try/") return <PublicShell wide={false}>{children}</PublicShell>;
  return (
    <div className="flex min-h-screen flex-col lg:flex-row">
      <aside className="border-b border-line bg-panel lg:sticky lg:top-0 lg:h-screen lg:w-56 lg:shrink-0 lg:border-b-0 lg:border-r">
        <div className="flex items-center justify-between gap-3 px-4 py-3 lg:block lg:px-5 lg:py-5">
          <Link href="/" className="flex items-center gap-2">
            <span className="grid h-6 w-6 place-items-center rounded bg-accent font-mono text-[11px] font-bold text-bg">R</span>
            <span className="text-[15px] font-semibold tracking-tight">
              RELAY <span className="font-normal text-muted">Studio</span>
            </span>
          </Link>
          <div className="lg:mt-3">
            <span className="inline-flex items-center gap-1.5 rounded border border-warn/40 bg-warn/10 px-1.5 py-0.5 font-mono text-[10.5px] font-semibold tracking-widest text-warn">
              <span className="h-1.5 w-1.5 rounded-full bg-warn" />
              DEVNET
            </span>
          </div>
        </div>
        <nav className="flex gap-1 overflow-x-auto px-2 pb-2 lg:flex-col lg:gap-0.5 lg:px-3 lg:pb-0" aria-label="Main">
          {NAV.map((n) => (
            <div key={n.href} className="contents">
              {n.group && <div className="hidden px-2 pb-1 pt-4 text-[10.5px] font-medium uppercase tracking-widest text-faint lg:block">{n.group}</div>}
              <Link
                href={n.href}
                className={cx(
                  "whitespace-nowrap rounded-md px-2.5 py-1.5 text-[13px] transition-colors",
                  isActive(pathname, n.href) ? "bg-panel2 text-fg" : "text-muted hover:bg-panel2/60 hover:text-fg",
                )}
              >
                {n.label}
              </Link>
            </div>
          ))}
        </nav>
        <div className="hidden px-5 py-5 text-xs text-faint lg:absolute lg:bottom-0 lg:block">
          <a href={GITHUB_URL} target="_blank" rel="noreferrer" className="hover:text-fg">
            GitHub ↗
          </a>
          <span className="mx-1.5">·</span>Apache-2.0
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between gap-3 border-b border-line px-4 py-2.5 lg:px-6">
          <p className="hidden text-xs text-muted sm:block">
            All data is read live from Solana <span className="text-warn">Devnet</span> via <span className="font-mono">@relay-protocol/sdk</span>.
          </p>
          <div className="ml-auto">
            <WalletMultiButton />
          </div>
        </header>
        <InspectBar />
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 lg:px-6">{children}</main>
      </div>
    </div>
  );
}
