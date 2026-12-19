/** Push services browsers use. Subscriptions pointing anywhere else are refused (the server POSTs to the endpoint). */
const EXACT = new Set(["web.push.apple.com", "fcm.googleapis.com"]);
const SUFFIXES = [".push.services.mozilla.com", ".notify.windows.com", ".push.apple.com"];

export function isPushEndpointAllowed(endpoint: string): boolean {
  let u: URL;
  try {
    u = new URL(endpoint);
  } catch {
    return false;
  }
  if (u.protocol !== "https:" || u.port || u.username || u.password) return false;
  const host = u.hostname.toLowerCase();
  return EXACT.has(host) || SUFFIXES.some((s) => host.endsWith(s) && host.length > s.length);
}

/** Cookie that hides the after-login push banner: "later" (dismissed, 14 days) or "off" (turned off in the profile). */
export const PUSH_PROMPT_COOKIE = "push_prompt";
