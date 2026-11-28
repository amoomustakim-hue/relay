"use client";

import Link from "next/link";
import { cx } from "./ui";

/** RELAY mascot: a friendly rounded agent face. Eyes blink (CSS, off under reduced motion). */
export function Mascot({ size = 120, mood = "happy", tone = "light", className }: { size?: number; mood?: "happy" | "calm" | "wow" | "sad"; tone?: "light" | "dark"; className?: string }) {
  const ink = tone === "light" ? "#12131c" : "#ffffff";
  const face = tone === "light" ? "#ffffff" : "#12131c";
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" className={className} aria-hidden>
      {/* antenna */}
      <line x1="60" y1="16" x2="60" y2="28" stroke={ink} strokeWidth="4" strokeLinecap="round" />
      <circle cx="60" cy="12" r="6" fill="#ffd60a" stroke={ink} strokeWidth="3" />
      {/* head */}
      <rect x="14" y="28" width="92" height="78" rx="34" fill={face} stroke={ink} strokeWidth="4" />
      {/* ears */}
      <rect x="6" y="56" width="10" height="22" rx="5" fill={ink} />
      <rect x="104" y="56" width="10" height="22" rx="5" fill={ink} />
      {/* eyes */}
      <g className="blink">
        <circle cx="44" cy="60" r="11" fill={tone === "light" ? "#fff" : "#12131c"} stroke={ink} strokeWidth="4" />
        <circle cx="76" cy="60" r="11" fill={tone === "light" ? "#fff" : "#12131c"} stroke={ink} strokeWidth="4" />
        <circle cx={mood === "wow" ? 44 : 46} cy="61" r="5" fill={ink} />
        <circle cx={mood === "wow" ? 76 : 78} cy="61" r="5" fill={ink} />
      </g>
      {/* brows */}
      {mood !== "calm" && (
        <>
          <path d="M34 44 q10 -6 18 -1" stroke={ink} strokeWidth="4" fill="none" strokeLinecap="round" />
          <path d="M68 43 q8 -5 18 1" stroke={ink} strokeWidth="4" fill="none" strokeLinecap="round" />
        </>
      )}
      {/* mouth */}
      {mood === "happy" && <path d="M44 82 q16 16 32 0 z" fill={ink} />}
      {mood === "happy" && <path d="M50 88 q10 6 20 0" fill="#ff7a59" />}
      {mood === "calm" && <path d="M48 84 q12 8 24 0" stroke={ink} strokeWidth="4" fill="none" strokeLinecap="round" />}
      {mood === "wow" && <ellipse cx="60" cy="86" rx="7" ry="8" fill={ink} />}
      {mood === "sad" && <path d="M47 90 q13 -10 26 0" stroke={ink} strokeWidth="4" fill="none" strokeLinecap="round" />}
    </svg>
  );
}

export function Wordmark({ tone = "dark", href = "/" }: { tone?: "dark" | "light"; href?: string }) {
  return (
    <Link href={href} className={cx("flex items-center gap-2 font-display text-[19px] font-extrabold tracking-[-0.04em]", tone === "light" ? "text-white" : "text-fg")}>
      <span className={cx("grid h-7 w-7 place-items-center rounded-full", tone === "light" ? "bg-white" : "bg-navy")}>
        <span className={cx("h-2.5 w-2.5 rounded-full", tone === "light" ? "bg-violet" : "bg-sun")} />
      </span>
      RELAY
    </Link>
  );
}

export function DevnetPill({ tone = "dark" }: { tone?: "dark" | "light" }) {
  return (
    <span className={cx("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider", tone === "light" ? "bg-white/15 text-white" : "bg-sun text-navy")}>
      <span className={cx("h-1.5 w-1.5 rounded-full", tone === "light" ? "bg-sun" : "bg-navy")} />
      Devnet
    </span>
  );
}

/** Pill link in the design system. */
export function Pill({ href, children, variant = "dark", external, className }: { href: string; children: React.ReactNode; variant?: "dark" | "light" | "violet" | "outline" | "sun"; external?: boolean; className?: string }) {
  const v = {
    dark: "bg-navy text-white hover:bg-navy2",
    light: "bg-white text-navy hover:bg-cream",
    violet: "bg-violet text-white hover:bg-accent-strong",
    outline: "border border-current hover:bg-black/5",
    sun: "bg-sun text-navy hover:brightness-95",
  }[variant];
  const cls = cx("inline-flex h-12 items-center justify-center gap-2 whitespace-nowrap rounded-full px-6 text-[15px] font-semibold transition", v, className);
  return external ? (
    <a href={href} target="_blank" rel="noreferrer" className={cls}>
      {children}
    </a>
  ) : (
    <Link href={href} className={cls}>
      {children}
    </Link>
  );
}
