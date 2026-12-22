"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

/** Distance (px, after resistance) the indicator must travel before letting go refreshes. */
const THRESHOLD = 64;
const MAX_PULL = 96;
/** Phones and small tablets with touch: the desktop layout has no pull gesture. */
const MOBILE_QUERY = "(pointer: coarse) and (max-width: 767px)";
/** Touches that start in these keep their own gestures. */
const IGNORE = "textarea, input, select, [contenteditable='true'], dialog, [role='dialog'], [data-no-pull-refresh]";

function scrolledAncestor(el: Element | null): boolean {
  for (let n = el; n && n !== document.body; n = n.parentElement) {
    if (n.scrollTop > 0) return true;
  }
  return false;
}

/**
 * Pull down from the top of a discussion page to re-fetch it (new threads, replies, unread dots) without a full
 * reload. Mobile only. While mounted it turns off the browser's own pull-to-refresh, so only one runs.
 */
export function PullToRefresh() {
  const router = useRouter();
  const [pull, setPull] = useState(0);
  const [refreshing, startRefresh] = useTransition();
  const start = useRef<{ y: number; x: number } | null>(null);
  const pullRef = useRef(0);

  useEffect(() => {
    const mq = window.matchMedia(MOBILE_QUERY);
    if (!mq.matches) return;
    const html = document.documentElement;
    const prevOverscroll = html.style.overscrollBehaviorY;
    html.style.overscrollBehaviorY = "none";

    const set = (v: number) => {
      pullRef.current = v;
      setPull(v);
    };
    const onStart = (e: TouchEvent) => {
      const t = e.target as Element | null;
      if (window.scrollY > 0 || e.touches.length !== 1 || t?.closest(IGNORE) || scrolledAncestor(t)) {
        start.current = null;
        return;
      }
      start.current = { y: e.touches[0].clientY, x: e.touches[0].clientX };
    };
    const onMove = (e: TouchEvent) => {
      if (!start.current) return;
      const dy = e.touches[0].clientY - start.current.y;
      const dx = e.touches[0].clientX - start.current.x;
      // a sideways swipe (e.g. back gesture) or scrolling up is not a pull
      if (dy <= 0 || Math.abs(dx) > dy || window.scrollY > 0) {
        if (pullRef.current) set(0);
        return;
      }
      if (e.cancelable) e.preventDefault();
      set(Math.min(MAX_PULL, dy * 0.5));
    };
    const onEnd = () => {
      if (!start.current) return;
      start.current = null;
      if (pullRef.current >= THRESHOLD) startRefresh(() => router.refresh());
      set(0);
    };

    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: false });
    window.addEventListener("touchend", onEnd);
    window.addEventListener("touchcancel", onEnd);
    return () => {
      html.style.overscrollBehaviorY = prevOverscroll;
      window.removeEventListener("touchstart", onStart);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onEnd);
      window.removeEventListener("touchcancel", onEnd);
    };
  }, [router]);

  const visible = pull > 0 || refreshing;
  const offset = refreshing ? THRESHOLD : pull;
  const ready = pull >= THRESHOLD;
  return (
    <div
      aria-hidden={!refreshing}
      className="pointer-events-none fixed inset-x-0 top-0 z-30 flex justify-center md:hidden"
      style={{
        transform: `translateY(calc(env(safe-area-inset-top) + ${offset - 40}px))`,
        opacity: visible ? Math.min(1, offset / THRESHOLD) : 0,
        transition: pull > 0 ? "none" : "transform 200ms ease, opacity 200ms ease",
      }}
    >
      <div className="flex h-10 w-10 items-center justify-center rounded-full border border-gray-200 bg-white shadow-md">
        {refreshing ? (
          <span role="status" aria-label="Refreshing" className="h-5 w-5 animate-spin rounded-full border-2 border-gray-300 border-t-brand-primary" />
        ) : (
          <svg
            viewBox="0 0 24 24"
            className={`h-5 w-5 ${ready ? "text-brand-primary" : "text-gray-500"}`}
            style={{ transform: `rotate(${ready ? 180 : (pull / THRESHOLD) * 180}deg)`, transition: "transform 120ms" }}
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M12 5v14M5 12l7 7 7-7" />
          </svg>
        )}
      </div>
    </div>
  );
}
