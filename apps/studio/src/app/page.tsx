"use client";

// Public landing page: stacked full-width colour panels that slide over each other, with
// scroll-linked reveals. All illustrations are original SVG/CSS. Reduced motion renders final states.

import { useEffect, useState } from "react";
import Link from "next/link";
import { Wordmark } from "@/components/brand";
import { cx } from "@/components/ui";
import { BuiltFor, Carousel, Hero, Rules, Statement, Stats, Verdicts } from "@/components/landing/sections1";
import { ColourIn, Footer, GetStarted, Mosaic, OpenSource, PlugIn } from "@/components/landing/sections2";
import { useSession } from "@/lib/session";

function TopBar() {
  const { session } = useSession();
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > window.innerHeight * 0.6);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-50">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
        <div className={cx("pointer-events-auto rounded-full px-3 py-1.5 transition-colors", scrolled ? "bg-white/90 shadow-sm backdrop-blur" : "")}>
          <Wordmark tone={scrolled ? "dark" : "light"} />
        </div>
        <Link
          href={session ? "/app/" : "/signin/"}
          className="pointer-events-auto inline-flex h-9 items-center rounded-full bg-navy px-4 text-[13px] font-semibold text-white shadow-sm transition hover:bg-navy2"
        >
          {session ? "Open dashboard" : "Sign in"}
        </Link>
      </div>
    </header>
  );
}

export default function LandingPage() {
  return (
    <div className="overflow-x-clip bg-navy">
      <TopBar />
      <Hero />
      <Stats />
      <Rules />
      <Carousel />
      <BuiltFor />
      <Verdicts />
      <Statement />
      <ColourIn />
      <Mosaic />
      <GetStarted />
      <OpenSource />
      <PlugIn />
      <Footer />
    </div>
  );
}
