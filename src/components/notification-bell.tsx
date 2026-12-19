"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { setBadge } from "@/lib/standalone";

/** Dispatch on `window` after marking notifications read without a navigation, so the bell refreshes now. */
export const NOTIFICATIONS_CHANGED = "notifications-changed";

export function NotificationBell({ initial }: { initial: number }) {
  const [count, setCount] = useState(initial);
  const pathname = usePathname();
  useEffect(() => {
    const tick = async () => {
      try {
        const r = await fetch("/api/notifications/count", { cache: "no-store" });
        if (r.ok) setCount((await r.json()).count);
      } catch {}
    };
    void tick(); // refresh after navigation (the layout's count can predate mark-as-read)
    const id = setInterval(tick, 60_000);
    window.addEventListener(NOTIFICATIONS_CHANGED, tick);
    return () => {
      clearInterval(id);
      window.removeEventListener(NOTIFICATIONS_CHANGED, tick);
    };
  }, [pathname]);
  // installed app: the home screen badge follows the unread count
  useEffect(() => setBadge(count), [count]);
  return (
    <Link href="/notifications" className="relative rounded-md p-1.5 text-gray-600 hover:bg-gray-100" aria-label={`Notifications${count ? `, ${count} unread` : ""}`}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
        <path d="M13.7 21a2 2 0 0 1-3.4 0" />
      </svg>
      {count > 0 && (
        <span className="absolute -right-0.5 -top-0.5 min-w-4 rounded-full bg-brand-accent px-1 text-center text-[10px] font-semibold leading-4 text-white">
          {count > 99 ? "99+" : count}
        </span>
      )}
    </Link>
  );
}
