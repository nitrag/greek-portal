/**
 * Optional Google reCAPTCHA v3 check on the login form. It is on only when RECAPTCHA_SECRET_KEY and
 * RECAPTCHA_SITE_KEY are both set (and Turnstile is not configured; see src/server/captcha.ts).
 * v3 never shows a challenge: it returns a score from 0.0 (likely a bot) to 1.0 (likely a person).
 */

export const RECAPTCHA_ACTION = "login";
const VERIFY_URL = "https://www.google.com/recaptcha/api/siteverify";

/**
 * Lowest score that may sign in. The default 0.3 is lenient: Google suggests 0.5 as a starting point, and a lower
 * bar turns away fewer real members on VPNs or privacy browsers. Raise RECAPTCHA_MIN_SCORE if bots get through.
 */
export const RECAPTCHA_DEFAULT_MIN_SCORE = 0.3;

export type RecaptchaClientConfig = { siteKey: string };

let warned = false;

/** What the login page passes to the client, or null when reCAPTCHA is off. */
export function recaptchaConfig(env: NodeJS.ProcessEnv = process.env): RecaptchaClientConfig | null {
  const secret = env.RECAPTCHA_SECRET_KEY?.trim();
  if (!secret) return null;
  const siteKey = env.RECAPTCHA_SITE_KEY?.trim();
  if (!siteKey) {
    if (!warned) console.warn("RECAPTCHA_SECRET_KEY is set but RECAPTCHA_SITE_KEY is not: reCAPTCHA is off");
    warned = true;
    return null;
  }
  return { siteKey };
}

export function recaptchaMinScore(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env.RECAPTCHA_MIN_SCORE?.trim();
  const n = raw ? Number(raw) : NaN;
  return Number.isFinite(n) && n >= 0 && n <= 1 ? n : RECAPTCHA_DEFAULT_MIN_SCORE;
}

/**
 * Check a reCAPTCHA v3 token with Google. Fails closed: a missing or rejected token, a token made for another
 * action, a score below RECAPTCHA_MIN_SCORE, or an unreachable siteverify all return false.
 */
export async function verifyRecaptcha(token: string | undefined, remoteIp: string | undefined, env: NodeJS.ProcessEnv = process.env): Promise<boolean> {
  const secret = env.RECAPTCHA_SECRET_KEY?.trim();
  if (!secret || !token || token.length > 4096) return false;
  const body = new URLSearchParams({ secret, response: token });
  if (remoteIp && remoteIp !== "unknown") body.set("remoteip", remoteIp);
  try {
    const res = await fetch(VERIFY_URL, { method: "POST", body, signal: AbortSignal.timeout(8_000) });
    if (!res.ok) {
      console.error("recaptcha siteverify returned", res.status);
      return false;
    }
    const data = (await res.json()) as { success?: boolean; score?: number; action?: string; "error-codes"?: string[] };
    if (!data.success) {
      console.warn("recaptcha rejected a token", (data["error-codes"] ?? []).join(","));
      return false;
    }
    if (data.action !== RECAPTCHA_ACTION) return false;
    const min = recaptchaMinScore(env);
    if (typeof data.score !== "number" || data.score < min) {
      console.warn("recaptcha score below threshold", data.score, "<", min);
      return false;
    }
    return true;
  } catch (e) {
    console.error("recaptcha siteverify failed", e instanceof Error ? e.message : "unknown error");
    return false;
  }
}
