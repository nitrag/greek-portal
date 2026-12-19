import { recaptchaConfig, verifyRecaptcha, type RecaptchaClientConfig } from "@/server/recaptcha";
import { turnstileConfig, verifyTurnstile, type TurnstileClientConfig } from "@/server/turnstile";

/**
 * The bot check on the login form, if any: Cloudflare Turnstile when TURNSTILE_* is set, else Google reCAPTCHA v3
 * when RECAPTCHA_* is set, else none. Turnstile wins if both are configured.
 */
export type CaptchaClientConfig = ({ provider: "turnstile" } & TurnstileClientConfig) | ({ provider: "recaptcha" } & RecaptchaClientConfig);

let warned = false;

export function captchaConfig(env: NodeJS.ProcessEnv = process.env): CaptchaClientConfig | null {
  const t = turnstileConfig(env);
  const r = recaptchaConfig(env);
  if (t && r && !warned) {
    console.warn("Both Turnstile and reCAPTCHA are configured: using Turnstile");
    warned = true;
  }
  if (t) return { provider: "turnstile", ...t };
  if (r) return { provider: "recaptcha", ...r };
  return null;
}

/** True when no bot check is configured, or the token passes the configured one. */
export async function verifyCaptcha(token: string | undefined, remoteIp: string | undefined, env: NodeJS.ProcessEnv = process.env): Promise<boolean> {
  const c = captchaConfig(env);
  if (!c) return true;
  return c.provider === "turnstile" ? verifyTurnstile(token, remoteIp, env) : verifyRecaptcha(token, remoteIp, env);
}
