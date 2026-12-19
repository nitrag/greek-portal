"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { enablePush, hidePushPrompt } from "@/lib/push-client";
import { isStandalone, pushSupported } from "@/lib/standalone";

/**
 * Installed app only: after login, a bottom banner offers to turn on push for this device. The system permission
 * dialog opens from the tap (iOS ignores a request made on page load). "Not now" sets a cookie that hides the banner
 * for 14 days (the layout doesn't render it while the cookie is set). Not shown on /profile, which has its own control.
 */
export function PushPrompt({ vapidKey }: { vapidKey: string | null }) {
  const pathname = usePathname();
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    if (!vapidKey || !isStandalone() || !pushSupported() || Notification.permission === "denied") return;
    let cancelled = false;
    navigator.serviceWorker
      .getRegistration()
      .then((reg) => reg?.pushManager.getSubscription())
      .then((sub) => {
        if (!cancelled && !sub) setShow(true);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [vapidKey]);

  if (!show || !vapidKey || pathname === "/profile") return null;

  const enable = () =>
    start(async () => {
      setError(null);
      const r = await enablePush(vapidKey);
      if (r.ok || r.denied) return setShow(false);
      if (r.error) return setError(r.error);
      setShow(false); // closed the system dialog without choosing: ask again next time
    });

  const later = () => {
    hidePushPrompt("later");
    setShow(false);
  };

  return (
    <div
      role="region"
      aria-label="Turn on notifications"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-gray-200 bg-white shadow-[0_-4px_12px_rgba(0,0,0,0.08)]"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
        <p className="min-w-0 flex-1 text-sm">
          <span className="font-semibold">Turn on notifications?</span>{" "}
          <span className="text-gray-600">Get replies, @mentions and announcements on this device.</span>
          {error && (
            <span role="alert" className="mt-1 block text-danger">
              {error}
            </span>
          )}
        </p>
        <div className="flex shrink-0 gap-2">
          <button type="button" className="btn-ghost" onClick={later} disabled={pending}>
            Not now
          </button>
          <button type="button" className="btn-primary" onClick={enable} disabled={pending}>
            Turn on
          </button>
        </div>
      </div>
    </div>
  );
}
