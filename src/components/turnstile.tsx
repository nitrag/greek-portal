"use client";

import { useEffect, useImperativeHandle, useRef, type Ref } from "react";

/** Minimal typing for the parts of Cloudflare's Turnstile API used here. */
type TurnstileApi = {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string;
  reset: (id: string) => void;
  remove: (id: string) => void;
};
declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SCRIPT_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
let scriptPromise: Promise<TurnstileApi> | null = null;

function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  scriptPromise ??= new Promise<TurnstileApi>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = SCRIPT_SRC;
    s.async = true;
    s.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error("turnstile did not load")));
    s.onerror = () => {
      scriptPromise = null; // allow a retry on the next mount
      reject(new Error("turnstile did not load"));
    };
    document.head.appendChild(s);
  });
  return scriptPromise;
}

export type TurnstileHandle = {
  /** The current token, waiting up to `timeoutMs` for the widget to produce one; null if none came. */
  token: (timeoutMs?: number) => Promise<string | null>;
  /** Discard the used token and get a fresh one (tokens are single-use). */
  reset: () => void;
};

/**
 * Cloudflare Turnstile widget. Renders as soon as it mounts, so with the default `interaction-only` appearance the
 * check usually finishes in the background before the visitor submits.
 */
export function Turnstile({ siteKey, appearance, action, ref }: { siteKey: string; appearance: string; action: string; ref?: Ref<TurnstileHandle> }) {
  const el = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | null>(null);
  const token = useRef<string | null>(null);
  const waiters = useRef(new Set<(t: string) => void>());

  useEffect(() => {
    let cancelled = false;
    loadTurnstile()
      .then((ts) => {
        if (cancelled || !el.current) return;
        widgetId.current = ts.render(el.current, {
          sitekey: siteKey,
          action,
          appearance,
          callback: (t: string) => {
            token.current = t;
            for (const w of waiters.current) w(t);
            waiters.current.clear();
          },
          "expired-callback": () => (token.current = null), // refresh-expired defaults to auto
          "error-callback": () => {
            token.current = null; // returning nothing lets Turnstile retry on its own
          },
        });
      })
      .catch(() => {
        /* token() then times out and the form shows an error */
      });
    return () => {
      cancelled = true;
      if (widgetId.current && window.turnstile) window.turnstile.remove(widgetId.current);
      widgetId.current = null;
    };
  }, [siteKey, appearance, action]);

  useImperativeHandle(
    ref,
    () => ({
      token: (timeoutMs = 30_000) => {
        if (token.current) return Promise.resolve(token.current);
        return new Promise<string | null>((resolve) => {
          const done = (t: string | null) => {
            clearTimeout(timer);
            waiters.current.delete(done);
            resolve(t);
          };
          const timer = setTimeout(() => done(null), timeoutMs);
          waiters.current.add(done);
        });
      },
      reset: () => {
        token.current = null;
        if (widgetId.current && window.turnstile) window.turnstile.reset(widgetId.current);
      },
    }),
    [],
  );

  return <div ref={el} className="flex justify-center empty:hidden" />;
}
