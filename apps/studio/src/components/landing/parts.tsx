"use client";

import { useEffect, useRef, useState } from "react";
import { useInView, useReducedMotion, useScrollProgress } from "@/lib/motion";
import { cx } from "../ui";

/** Headline revealed word by word on load (dim → full). */
export function WordReveal({ text, className, delay = 0 }: { text: string; className?: string; delay?: number }) {
  const reduced = useReducedMotion();
  const [on, setOn] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setOn(true), 60);
    return () => clearTimeout(t);
  }, []);
  const words = text.split(" ");
  return (
    <span className={className}>
      {words.map((w, i) => (
        <span
          key={i}
          className="inline-block transition-opacity duration-500"
          style={{ opacity: reduced || on ? 1 : 0.22, transitionDelay: reduced ? "0ms" : `${delay + i * 110}ms` }}
        >
          {w}
          {i < words.length - 1 ? " " : ""}
        </span>
      ))}
    </span>
  );
}

/** Heading whose words turn from grey to ink as it scrolls into view. */
export function ScrollWords({ text, className, from = "text-fg/20", to = "text-fg" }: { text: string; className?: string; from?: string; to?: string }) {
  const ref = useRef<HTMLHeadingElement>(null);
  const p = useScrollProgress(ref, 0.9, 0.45);
  const words = text.split(" ");
  return (
    <h2 ref={ref} className={className}>
      {words.map((w, i) => (
        <span key={i} className={cx("transition-colors duration-300", p * words.length > i + 0.3 ? to : from)}>
          {w}{" "}
        </span>
      ))}
    </h2>
  );
}

/** Children rise in once visible. */
export function Rise({ children, className, delay = 0 }: { children: React.ReactNode; className?: string; delay?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const seen = useInView(ref);
  const reduced = useReducedMotion();
  return (
    <div
      ref={ref}
      className={cx("transition-all duration-700 ease-out", className)}
      style={reduced || seen ? { transitionDelay: `${delay}ms` } : { opacity: 0, transform: "translateY(28px)" }}
    >
      {children}
    </div>
  );
}

/** Small character face used on cards (original RELAY style). */
export function Face({ mood = "happy", ink = "#12131c", size = 64 }: { mood?: "happy" | "wow" | "sad" | "calm"; ink?: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden>
      <g className="blink">
        <circle cx="22" cy="26" r="7" fill="#fff" stroke={ink} strokeWidth="3" />
        <circle cx="42" cy="26" r="7" fill="#fff" stroke={ink} strokeWidth="3" />
        <circle cx={mood === "sad" ? 21 : 23} cy={mood === "sad" ? 28 : 27} r="3" fill={ink} />
        <circle cx={mood === "sad" ? 41 : 43} cy={mood === "sad" ? 28 : 27} r="3" fill={ink} />
      </g>
      {mood === "happy" && <path d="M22 40 q10 11 20 0 z" fill={ink} />}
      {mood === "wow" && <ellipse cx="32" cy="43" rx="5" ry="6" fill={ink} />}
      {mood === "sad" && <path d="M23 46 q9 -8 18 0" stroke={ink} strokeWidth="3" fill="none" strokeLinecap="round" />}
      {mood === "calm" && <path d="M24 42 q8 5 16 0" stroke={ink} strokeWidth="3" fill="none" strokeLinecap="round" />}
    </svg>
  );
}

// ---------------------------------------------------------------- line-art icons (stroke only)

const S = { fill: "none", stroke: "currentColor", strokeWidth: 2.4, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };

export function IconCap() {
  return (
    <svg viewBox="0 0 64 64" className="h-14 w-14" aria-hidden>
      <rect x="10" y="18" width="44" height="30" rx="8" {...S} />
      <path d="M10 28h44" {...S} />
      <path d="M18 40h10" {...S} />
      <path d="M44 6v10M38 10l6 6 6-6" {...S} />
    </svg>
  );
}
export function IconCalendar() {
  return (
    <svg viewBox="0 0 64 64" className="h-14 w-14" aria-hidden>
      <rect x="10" y="14" width="44" height="40" rx="9" {...S} />
      <path d="M10 26h44M22 8v10M42 8v10" {...S} />
      <path d="M20 44c6-10 12 2 24-8" {...S} />
    </svg>
  );
}
export function IconPeople() {
  return (
    <svg viewBox="0 0 64 64" className="h-14 w-14" aria-hidden>
      <circle cx="24" cy="24" r="8" {...S} />
      <circle cx="44" cy="28" r="6" {...S} />
      <path d="M10 50c2-10 8-14 14-14s12 4 14 14" {...S} />
      <path d="M38 48c2-6 5-9 9-9 4 0 7 3 8 9" {...S} />
      <path d="M48 10l3 3 6-6" {...S} />
    </svg>
  );
}
export function IconHand() {
  return (
    <svg viewBox="0 0 64 64" className="h-14 w-14" aria-hidden>
      <path d="M20 34V16a4 4 0 0 1 8 0v14M28 28V12a4 4 0 0 1 8 0v16M36 28V16a4 4 0 0 1 8 0v18" {...S} />
      <path d="M44 30a4 4 0 0 1 8 0v8c0 10-8 18-18 18h-2c-8 0-12-4-16-10l-6-9a4 4 0 0 1 6-5l4 4" {...S} />
    </svg>
  );
}
export function IconBolt() {
  return (
    <svg viewBox="0 0 64 64" className="h-14 w-14" aria-hidden>
      <circle cx="32" cy="32" r="22" {...S} />
      <path d="M34 16 24 34h9l-3 14 10-18h-9z" {...S} />
    </svg>
  );
}
