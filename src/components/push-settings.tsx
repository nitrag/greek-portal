"use client";

import { useEffect, useState, useSyncExternalStore, useTransition } from "react";
import { NOTIFICATION_OPTIONS, type NotificationMode } from "@/lib/notification-modes";
import { enablePush, hidePushPrompt } from "@/lib/push-client";
import { isStandalone, pushSupported, registerServiceWorker } from "@/lib/standalone";
import { sendTestPushAction, setPushModeAction, unsubscribePushAction } from "@/app/(app)/profile/actions";

const noopSubscribe = () => () => {};

type State = "loading" | "unsupported" | "denied" | "off" | "on";

/**
 * Push notifications, only in the installed app (iOS exposes push only there; a browser tab gets a hint instead).
 * Permission is requested only from the "Enable" tap, never on load.
 */
export function PushSettings({ vapidKey, pushMode }: { vapidKey: string | null; pushMode: NotificationMode }) {
  const standalone = useSyncExternalStore(noopSubscribe, isStandalone, () => false);
  const [state, setState] = useState<State>("loading");
  const [mode, setMode] = useState<NotificationMode>(pushMode);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    if (!standalone || !vapidKey) return;
    let cancelled = false;
    (async () => {
      if (!pushSupported()) return setState("unsupported");
      if (Notification.permission === "denied") return setState("denied");
      const reg = await registerServiceWorker();
      const sub = await reg.pushManager.getSubscription();
      if (!cancelled) setState(sub && Notification.permission === "granted" ? "on" : "off");
    })().catch(() => !cancelled && setState("unsupported"));
    return () => {
      cancelled = true;
    };
  }, [standalone, vapidKey]);

  const enable = () =>
    start(async () => {
      setMessage(null);
      const r = await enablePush(vapidKey!);
      if (r.ok) {
        setState("on");
        setMessage({ ok: true, text: "Push notifications are on for this device." });
      } else if (r.error) {
        setMessage({ ok: false, text: r.error });
      } else {
        setState(r.denied ? "denied" : "off");
      }
    });

  const disable = () =>
    start(async () => {
      setMessage(null);
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        await unsubscribePushAction(sub.endpoint);
        await sub.unsubscribe().catch(() => {});
      }
      localStorage.removeItem("push-endpoint");
      hidePushPrompt("off"); // turned off on purpose: don't show the banner on this device
      setState("off");
      setMessage({ ok: true, text: "Push notifications are off for this device. You'll get emails instead." });
    });

  const test = () =>
    start(async () => {
      const r = await sendTestPushAction();
      setMessage(r.ok ? { ok: true, text: "Test sent. It should arrive in a few seconds." } : { ok: false, text: r.error });
    });

  const changeMode = (next: NotificationMode) =>
    start(async () => {
      const prev = mode;
      setMode(next);
      const r = await setPushModeAction(next);
      if (!r.ok) {
        setMode(prev);
        setMessage({ ok: false, text: r.error });
      }
    });

  return (
    <section className="card" aria-labelledby="push-heading">
      <h2 id="push-heading" className="mb-3 font-semibold">
        Push notifications
      </h2>
      {!standalone ? (
        <p className="text-sm text-gray-600">
          Add this site to your Home Screen to get push notifications. On iPhone: tap Share, then “Add to Home Screen”, then
          open it from there and come back to this page.
        </p>
      ) : !vapidKey ? (
        <p className="text-sm text-gray-600">Push notifications aren&apos;t set up on this server yet. You&apos;ll get emails instead.</p>
      ) : state === "loading" ? (
        <p className="text-sm text-gray-500">Checking this device…</p>
      ) : state === "unsupported" ? (
        <p className="text-sm text-gray-600">This device doesn&apos;t support push notifications. You&apos;ll get emails instead.</p>
      ) : state === "denied" ? (
        <p className="text-sm text-gray-600">
          Notifications are blocked for this app. Allow them in your device&apos;s Settings (Notifications), then reopen the app.
        </p>
      ) : state === "off" ? (
        <div className="space-y-2">
          <p className="text-sm text-gray-600">
            Get a notification on this device first. If you haven&apos;t opened it after a while, we&apos;ll email you.
          </p>
          <button type="button" className="btn-primary" onClick={enable} disabled={pending}>
            Enable notifications
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-gray-600">
            Push notifications are on for this device. If you don&apos;t open one after a while, we&apos;ll email you.
          </p>
          <fieldset className="space-y-3">
            <legend className="mb-2 text-sm font-medium">Push me about</legend>
            {NOTIFICATION_OPTIONS.map((o) => (
              <label key={o.value} className="flex items-start gap-3 text-sm">
                <input
                  type="radio"
                  name="pushMode"
                  value={o.value}
                  checked={mode === o.value}
                  onChange={() => changeMode(o.value)}
                  disabled={pending}
                  className="mt-1 size-4 accent-brand-primary"
                />
                <span>
                  <span className="font-medium">{o.label}</span>
                  {o.hint && <span className="block text-gray-500">{o.hint}</span>}
                </span>
              </label>
            ))}
          </fieldset>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-ghost" onClick={test} disabled={pending}>
              Send a test
            </button>
            <button type="button" className="btn-ghost" onClick={disable} disabled={pending}>
              Turn off on this device
            </button>
          </div>
        </div>
      )}
      {message && (
        <p role="status" className={`mt-3 text-sm ${message.ok ? "text-gray-600" : "text-danger"}`}>
          {message.text}
        </p>
      )}
    </section>
  );
}
