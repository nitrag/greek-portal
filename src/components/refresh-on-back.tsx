"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

// Back/forward navigation redisplays a page from the router's back/forward cache (and iOS Safari may restore the
// whole document from its bfcache), so server-rendered state such as unread dots is what it was when the page was
// last shown. Remember when the last history traversal happened, so a page that mounts right after one re-fetches.
let lastTraversal = -Infinity;
if (typeof window !== "undefined") {
  window.addEventListener("popstate", () => {
    lastTraversal = performance.now();
  });
}

/** Re-fetch the current route when it is shown again by back/forward, so it reflects what changed meanwhile. */
export function RefreshOnBack() {
  const router = useRouter();
  useEffect(() => {
    if (performance.now() - lastTraversal < 2000) {
      lastTraversal = -Infinity;
      router.refresh();
    }
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) router.refresh();
    };
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, [router]);
  return null;
}
