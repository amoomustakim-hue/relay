"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

/** Client-side redirect for old routes (static export has no server redirects). */
export function Redirect({ to }: { to: string }) {
  const router = useRouter();
  useEffect(() => {
    router.replace(to);
  }, [router, to]);
  return (
    <div className="grid min-h-screen place-items-center bg-bg p-6 text-sm text-muted">
      <p>
        This page moved.{" "}
        <Link href={to} className="font-medium text-accent underline">
          Continue
        </Link>
      </p>
    </div>
  );
}
