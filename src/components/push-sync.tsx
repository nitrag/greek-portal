"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { isStandalone, pushSupported } from "@/lib/standalone";
import { subscribePushAction } from "@/app/(app)/profile/actions";

const KEY = "push-endpoint";

/** The notification tag (thread/photo/event) for the page being viewed, matching the server's groupKey. */
function tagFor(pathname: string, photo: string | null): string | null {
  const t = /^\/t\/([0-9a-f-]{36})/i.exec(pathname);
  if (t) return `thread:${t[1].toLowerCase()}`;
  const e = /^\/calendar\/([0-9a-f-]{36})/i.exec(pathname);
  if (e) return `event:${e[1].toLowerCase()}`;
  if (pathname === "/gallery" && photo) return `photo:${photo.toLowerCase()}`;
  return null;
}

/**
 * Installed app only. On start, re-save the push subscription if the browser rotated its endpoint. On each page,
 * close any shown notification about the thread, photo or event being viewed.
 */
export function PushSync({ enabled }: { enabled: boolean }) {
  const pathname = usePathname();
  const photo = useSearchParams().get("photo");

  useEffect(() => {
    if (!enabled || !isStandalone() || !pushSupported() || Notification.permission !== "granted") return;
    (async () => {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      if (!sub || localStorage.getItem(KEY) === sub.endpoint) return;
      const r = await subscribePushAction(JSON.parse(JSON.stringify(sub)));
      if (r.ok) localStorage.setItem(KEY, sub.endpoint);
    })().catch(() => {});
  }, [enabled]);

  useEffect(() => {
    if (!enabled || !isStandalone() || !pushSupported()) return;
    const tag = tagFor(pathname, photo);
    if (!tag) return;
    navigator.serviceWorker.getRegistration().then((reg) => reg?.active?.postMessage({ type: "close-tag", tag })).catch(() => {});
  }, [enabled, pathname, photo]);

  return null;
}
