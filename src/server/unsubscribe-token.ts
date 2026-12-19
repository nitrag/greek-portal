import { createHmac, timingSafeEqual } from "node:crypto";

/** What a token may do. Each purpose is signed separately, so a digest token can never do anything else. */
export type UnsubscribePurpose = "digest-unsubscribe";

/** Weekly Digest unsubscribe links work for 3 months; each week's email carries a fresh one. */
export const TOKEN_TTL_MS = 90 * 24 * 3600_000;

function secret(): string {
  const s = process.env.UNSUBSCRIBE_SECRET || process.env.BETTER_AUTH_SECRET;
  if (!s) throw new Error("Set UNSUBSCRIBE_SECRET or BETTER_AUTH_SECRET");
  return s;
}

const sign = (payload: string) => createHmac("sha256", secret()).update(payload).digest("base64url");

/** Stateless signed token: base64url(json) + "." + HMAC. No table needed. */
export function signUnsubscribeToken(memberId: string, purpose: UnsubscribePurpose, now = Date.now()): string {
  const payload = Buffer.from(JSON.stringify({ m: memberId, p: purpose, e: now + TOKEN_TTL_MS })).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

/** The member id if the token is genuine, for this purpose and not expired; otherwise null. */
export function verifyUnsubscribeToken(token: string, purpose: UnsubscribePurpose, now = Date.now()): string | null {
  if (typeof token !== "string" || token.length > 500) return null;
  const [payload, mac, extra] = token.split(".");
  if (!payload || !mac || extra !== undefined) return null;
  const want = Buffer.from(sign(payload));
  const got = Buffer.from(mac);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  try {
    const v = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { m?: unknown; p?: unknown; e?: unknown };
    if (v.p !== purpose || typeof v.m !== "string" || typeof v.e !== "number" || v.e < now) return null;
    return /^[0-9a-f-]{36}$/i.test(v.m) ? v.m : null;
  } catch {
    return null;
  }
}
