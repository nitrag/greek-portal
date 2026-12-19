/**
 * Optional Cloudflare Turnstile check on the login form. It is on only when TURNSTILE_SECRET_KEY and
 * TURNSTILE_SITE_KEY are both set (src/server/captcha.ts picks between it and reCAPTCHA).
 */

export const TURNSTILE_ACTION = "login";
const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/**
 * Widget appearance (https://developers.cloudflare.com/turnstile/get-started/client-side-rendering/#appearance-modes).
 * Default `interaction-only` is the least intrusive: most visitors see nothing, and the widget shows only when
 * Cloudflare needs a click. How hard the challenge is comes from the widget mode in the Cloudflare dashboard
 * (Invisible, Non-interactive or Managed), which is set per site key, not here.
 */
export const TURNSTILE_APPEARANCES = ["interaction-only", "always", "execute"] as const;
export type TurnstileAppearance = (typeof TURNSTILE_APPEARANCES)[number];

export type TurnstileClientConfig = { siteKey: string; appearance: TurnstileAppearance };

let warned = false;

/** What the login page passes to the widget, or null when Turnstile is off. */
export function turnstileConfig(env: NodeJS.ProcessEnv = process.env): TurnstileClientConfig | null {
  const secret = env.TURNSTILE_SECRET_KEY?.trim();
  if (!secret) return null;
  const siteKey = env.TURNSTILE_SITE_KEY?.trim();
  if (!siteKey) {
    if (!warned) console.warn("TURNSTILE_SECRET_KEY is set but TURNSTILE_SITE_KEY is not: Turnstile is off");
    warned = true;
    return null;
  }
  const raw = env.TURNSTILE_APPEARANCE?.trim().toLowerCase();
  const appearance = (TURNSTILE_APPEARANCES as readonly string[]).includes(raw ?? "") ? (raw as TurnstileAppearance) : "interaction-only";
  return { siteKey, appearance };
}

/**
 * Check a widget token with Cloudflare. Fails closed: a missing token, a rejected token, a token made for another
 * action, or an unreachable siteverify all return false.
 */
export async function verifyTurnstile(token: string | undefined, remoteIp: string | undefined, env: NodeJS.ProcessEnv = process.env): Promise<boolean> {
  const secret = env.TURNSTILE_SECRET_KEY?.trim();
  if (!secret || !token || token.length > 2048) return false;
  const body = new URLSearchParams({ secret, response: token });
  if (remoteIp && remoteIp !== "unknown") body.set("remoteip", remoteIp);
  try {
    const res = await fetch(VERIFY_URL, { method: "POST", body, signal: AbortSignal.timeout(8_000) });
    if (!res.ok) {
      console.error("turnstile siteverify returned", res.status);
      return false;
    }
    const data = (await res.json()) as { success?: boolean; action?: string; "error-codes"?: string[] };
    if (!data.success) {
      console.warn("turnstile rejected a token", (data["error-codes"] ?? []).join(","));
      return false;
    }
    // Cloudflare's test keys return no action; a real token must come from the login widget
    return !data.action || data.action === TURNSTILE_ACTION;
  } catch (e) {
    console.error("turnstile siteverify failed", e instanceof Error ? e.message : "unknown error");
    return false;
  }
}
