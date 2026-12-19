"use client";

import type { Ref } from "react";
import { Recaptcha } from "@/components/recaptcha";
import { Turnstile } from "@/components/turnstile";
import type { CaptchaClientConfig } from "@/server/captcha";

export type CaptchaHandle = {
  /** A token for the server to verify, waiting up to `timeoutMs`; null if none came. */
  token: (timeoutMs?: number) => Promise<string | null>;
  /** Discard a used token (tokens are single-use). */
  reset: () => void;
};

/** The configured bot check (see src/server/captcha.ts). */
export function Captcha({ config, action, ref }: { config: CaptchaClientConfig; action: string; ref?: Ref<CaptchaHandle> }) {
  return config.provider === "turnstile" ? (
    <Turnstile ref={ref} siteKey={config.siteKey} appearance={config.appearance} action={action} />
  ) : (
    <Recaptcha ref={ref} siteKey={config.siteKey} action={action} />
  );
}
