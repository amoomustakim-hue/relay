"use client";

import { useEffect, useState } from "react";
import { PublicKey } from "@solana/web3.js";
import { explorerAddress } from "@relay-protocol/sdk";
import { shortAddr } from "@/lib/format";

export function cx(...c: (string | false | null | undefined)[]): string {
  return c.filter(Boolean).join(" ");
}

// ---------------------------------------------------------------- layout

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="font-display text-3xl font-bold tracking-[-0.03em] sm:text-4xl">{title}</h1>
        {subtitle && <div className="mt-1 text-sm text-muted">{subtitle}</div>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Card({ title, actions, children, className, pad = true }: { title?: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode; className?: string; pad?: boolean }) {
  return (
    <section className={cx("rounded-[28px] border border-line bg-panel shadow-[0_1px_2px_rgba(18,19,28,0.04)]", className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3.5">
          <h2 className="font-display text-[15px] font-semibold text-fg">{title}</h2>
          {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
        </header>
      )}
      <div className={pad ? "p-5" : undefined}>{children}</div>
    </section>
  );
}

export function KV({ rows }: { rows: [React.ReactNode, React.ReactNode][] }) {
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-2.5 text-sm sm:grid-cols-[minmax(130px,max-content)_1fr]">
      {rows.map(([k, v], i) => (
        <div key={i} className="contents">
          <dt className="text-xs uppercase tracking-wide text-faint sm:pt-0.5">{k}</dt>
          <dd className="-mt-1.5 min-w-0 sm:mt-0">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Stat({ label, value, sub }: { label: string; value: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <div className="rounded-[24px] border border-line bg-panel px-5 py-4">
      <div className="text-xs uppercase tracking-wide text-faint">{label}</div>
      <div className="mt-1 font-mono text-xl tabular-nums text-fg">{value}</div>
      {sub && <div className="mt-0.5 text-xs text-muted">{sub}</div>}
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="rounded-[24px] border border-dashed border-line px-4 py-8 text-center">
      <div className="text-sm text-fg">{title}</div>
      {children && <div className="mx-auto mt-1 max-w-md text-sm text-muted">{children}</div>}
    </div>
  );
}

export function Notice({ tone = "info", children }: { tone?: "info" | "warn" | "bad"; children: React.ReactNode }) {
  const c = tone === "warn" ? "border-warn/30 text-warn" : tone === "bad" ? "border-bad/30 text-bad" : "border-accent/25 text-accent";
  return <div className={cx("rounded-2xl border bg-panel px-4 py-3 text-sm", c)}>{children}</div>;
}

// ---------------------------------------------------------------- badges

type Tone = "neutral" | "good" | "warn" | "bad" | "accent";
export function Badge({ tone = "neutral", children }: { tone?: Tone; children: React.ReactNode }) {
  const c = {
    neutral: "border-line2 text-muted",
    good: "border-good/35 text-good bg-good/5",
    warn: "border-warn/35 text-warn bg-warn/5",
    bad: "border-bad/35 text-bad bg-bad/5",
    accent: "border-accent/35 text-accent bg-accent/5",
  }[tone];
  return <span className={cx("inline-flex items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-semibold", c)}>{children}</span>;
}

export function OutcomeBadge({ outcome }: { outcome: string }) {
  if (outcome === "executed") return <Badge tone="good">executed</Badge>;
  if (outcome === "approved_by_owner") return <Badge tone="accent">approved by owner</Badge>;
  if (outcome === "blocked_by_breaker") return <Badge tone="warn">blocked by breaker</Badge>;
  return <Badge>{outcome}</Badge>;
}

// ---------------------------------------------------------------- addresses

export function CopyButton({ text, className }: { text: string; className?: string }) {
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => setDone(false), 1200);
    return () => clearTimeout(t);
  }, [done]);
  return (
    <button
      type="button"
      onClick={() => {
        navigator.clipboard?.writeText(text).then(() => setDone(true), () => undefined);
      }}
      className={cx("shrink-0 rounded-full px-1.5 text-[11px] text-faint hover:bg-line hover:text-fg", className)}
      title="Copy"
      aria-label="Copy to clipboard"
    >
      {done ? "copied" : "copy"}
    </button>
  );
}

/** Monospace address with copy button and Devnet Explorer link. */
export function Addr({ value, short = false, label }: { value: PublicKey | string | null | undefined; short?: boolean; label?: string }) {
  if (!value) return <span className="text-faint">—</span>;
  const s = value.toString();
  return (
    <span className="inline-flex max-w-full items-center gap-1 align-middle">
      {label && <span className="mr-1 text-fg">{label}</span>}
      <a
        href={explorerAddress(s, "devnet")}
        target="_blank"
        rel="noreferrer"
        title={s}
        className={cx("font-mono text-[12.5px] text-fg/90 hover:text-accent", short ? "" : "break-all")}
      >
        {short ? shortAddr(s) : s}
      </a>
      <CopyButton text={s} />
    </span>
  );
}

// ---------------------------------------------------------------- controls

export function Button({
  variant = "default",
  size = "md",
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "default" | "primary" | "danger" | "ghost"; size?: "sm" | "md" }) {
  const v = {
    default: "border-line2 bg-panel text-fg hover:bg-panel2",
    primary: "border-transparent bg-accent text-white hover:bg-accent-strong",
    danger: "border-bad/40 bg-transparent text-bad hover:bg-bad/10",
    ghost: "border-transparent bg-transparent text-muted hover:text-fg hover:bg-panel2",
  }[variant];
  const s = size === "sm" ? "h-8 px-3 text-xs" : "h-10 px-4 text-[13.5px]";
  return (
    <button
      type="button"
      {...props}
      className={cx("inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full border font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40", v, s, className)}
    />
  );
}

export function Field({ label, hint, error, children }: { label: string; hint?: React.ReactNode; error?: string | null; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-muted">{label}</span>
      {children}
      {error ? <span className="mt-1 block text-xs text-bad">{error}</span> : hint ? <span className="mt-1 block text-xs text-faint">{hint}</span> : null}
    </label>
  );
}

export const inputCls =
  "h-9 w-full rounded-xl border border-line2 bg-panel px-3 text-sm text-fg placeholder:text-faint focus:border-accent/70 focus:outline-none";
export const monoInputCls = `${inputCls} font-mono text-[12.5px]`;

export function Modal({ open, title, onClose, children, footer }: { open: boolean; title: string; onClose(): void; children: React.ReactNode; footer?: React.ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/60 sm:items-center" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="max-h-[90vh] w-full overflow-y-auto rounded-t-[28px] border border-line bg-panel shadow-2xl sm:max-w-lg sm:rounded-[28px]"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <h3 className="text-sm font-semibold">{title}</h3>
          <button onClick={onClose} className="text-muted hover:text-fg" aria-label="Close">
            ×
          </button>
        </div>
        <div className="space-y-4 p-4">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t border-line px-4 py-3">{footer}</div>}
      </div>
    </div>
  );
}

export function Drawer({ open, title, onClose, children }: { open: boolean; title: string; onClose(): void; children: React.ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/50" onMouseDown={onClose}>
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="h-full w-full overflow-y-auto border-l border-line bg-panel sm:max-w-xl"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 flex items-center justify-between border-b border-line bg-panel px-4 py-3">
          <h3 className="text-sm font-semibold">{title}</h3>
          <button onClick={onClose} className="text-muted hover:text-fg" aria-label="Close">
            ×
          </button>
        </div>
        <div className="p-4">{children}</div>
      </aside>
    </div>
  );
}

export function Code({ children, lang }: { children: string; lang?: string }) {
  return (
    <div className="relative rounded-2xl border border-navy2 bg-navy text-white">
      <div className="flex items-center justify-between border-b border-white/10 px-3 py-1.5">
        <span className="font-mono text-[11px] uppercase tracking-wide text-white/50">{lang ?? "text"}</span>
        <CopyButton text={children} />
      </div>
      <pre className="overflow-x-auto p-4 font-mono text-[12.5px] leading-relaxed text-white/90">
        <code>{children}</code>
      </pre>
    </div>
  );
}

export function Spinner() {
  return <span className="inline-block h-3 w-3 animate-spin rounded-full border border-muted border-t-transparent align-middle" aria-label="Loading" />;
}

/** Re-render every second (countdowns). */
export function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}
