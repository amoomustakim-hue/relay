"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cx } from "@/components/ui";

const TABS = [
  { href: "/app/advanced/accounts/", label: "Execution Accounts" },
  { href: "/app/advanced/agents/", label: "Agents & policies" },
  { href: "/app/advanced/adapters/", label: "Adapters" },
];

export default function AdvancedLayout({ children }: { children: React.ReactNode }) {
  const p = usePathname() ?? "";
  const path = p.endsWith("/") ? p : `${p}/`;
  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center gap-2 rounded-full bg-panel2 p-1.5 sm:inline-flex">
        {TABS.map((t) => (
          <Link
            key={t.href}
            href={t.href}
            className={cx("rounded-full px-4 py-2 text-[13px] font-semibold", path.startsWith(t.href) ? "bg-navy text-white" : "text-muted hover:text-fg")}
          >
            {t.label}
          </Link>
        ))}
      </div>
      <p className="mb-6 text-sm text-muted">Advanced: every protocol control, account by account. Most people only need Home, Agent and Settings.</p>
      {children}
    </div>
  );
}
