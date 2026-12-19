"use client";

import { useEffect, useImperativeHandle, type Ref } from "react";
import type { CaptchaHandle } from "@/components/captcha";

/** Minimal typing for the parts of Google's reCAPTCHA v3 API used here. */
type RecaptchaApi = {
  ready: (cb: () => void) => void;
  execute: (siteKey: string, opts: { action: string }) => Promise<string>;
};
declare global {
  interface Window {
    grecaptcha?: RecaptchaApi;
  }
}

let scriptPromise: Promise<RecaptchaApi> | null = null;

function loadRecaptcha(siteKey: string): Promise<RecaptchaApi> {
  scriptPromise ??= new Promise<RecaptchaApi>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = `https://www.google.com/recaptcha/api.js?render=${encodeURIComponent(siteKey)}`;
    s.async = true;
    s.onload = () => {
      const g = window.grecaptcha;
      if (g) g.ready(() => resolve(g));
      else reject(new Error("recaptcha did not load"));
    };
    s.onerror = () => {
      scriptPromise = null; // allow a retry
      reject(new Error("recaptcha did not load"));
    };
    document.head.appendChild(s);
  });
  return scriptPromise;
}

/**
 * Google reCAPTCHA v3: no widget and no challenge, only a score. The script loads on mount (so Google sees the
 * visit), and a token is made at submit time because v3 tokens expire after two minutes.
 */
export function Recaptcha({ siteKey, action, ref }: { siteKey: string; action: string; ref?: Ref<CaptchaHandle> }) {
  useEffect(() => {
    loadRecaptcha(siteKey).catch(() => {
      /* token() retries the load and returns null if it still fails */
    });
  }, [siteKey]);

  useImperativeHandle(
    ref,
    () => ({
      token: async (timeoutMs = 15_000) => {
        let timer: ReturnType<typeof setTimeout> | undefined;
        const timeout = new Promise<null>((r) => (timer = setTimeout(() => r(null), timeoutMs)));
        const run = loadRecaptcha(siteKey).then((g) => g.execute(siteKey, { action }));
        try {
          return await Promise.race([run, timeout]);
        } catch {
          return null;
        } finally {
          clearTimeout(timer);
        }
      },
      reset: () => {}, // every token() call makes a fresh token
    }),
    [siteKey, action],
  );

  return null;
}
