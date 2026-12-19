import { AsyncLocalStorage } from "node:async_hooks";
import { randomBytes } from "node:crypto";

/**
 * Lets server code ask Better Auth for a magic link and get the URL back instead of an email.
 * The nonce travels in the plugin's `metadata`; `sendMagicLink` (src/lib/auth.ts) hands the URL to the waiting
 * caller and skips the email only when it knows the nonce, so a client-supplied metadata value cannot suppress mail.
 */
const waiting = new Map<string, (url: string) => void>();

export function expectLink(): { nonce: string; link: Promise<string | null>; cancel: () => void } {
  const nonce = randomBytes(16).toString("hex");
  let resolve!: (url: string | null) => void;
  const link = new Promise<string | null>((r) => (resolve = r));
  waiting.set(nonce, resolve);
  return { nonce, link, cancel: () => waiting.delete(nonce) };
}

/** True when `nonce` was registered by expectLink (the URL was delivered; do not send an email). */
export function deliverLink(nonce: unknown, url: string): boolean {
  if (typeof nonce !== "string") return false;
  const resolve = waiting.get(nonce);
  if (!resolve) return false;
  waiting.delete(nonce);
  resolve(url);
  return true;
}

/**
 * Combined sign-in email: the login action requests a magic link AND a code inside `collectSignIn`, and both
 * Better Auth send hooks hand their part to the collector instead of mailing it. The collector travels in
 * AsyncLocalStorage, so only server code running inside the callback can divert a send; a request made straight
 * to Better Auth's HTTP endpoints finds no collector (and is rejected, see src/lib/auth.ts).
 */
type Collector = { url: (v: string) => void; otp: (v: string) => void };
const collectors = new AsyncLocalStorage<Collector>();

export async function collectSignIn(run: () => Promise<unknown>, timeoutMs = 10_000): Promise<{ url: string; otp: string }> {
  let setUrl!: (v: string) => void;
  let setOtp!: (v: string) => void;
  const url = new Promise<string>((r) => (setUrl = r));
  const otp = new Promise<string>((r) => (setOtp = r));
  await collectors.run({ url: setUrl, otp: setOtp }, run);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, rej) => (timer = setTimeout(() => rej(new Error("sign-in link or code was not produced")), timeoutMs)));
  try {
    const [u, o] = await Promise.race([Promise.all([url, otp]), timeout]);
    return { url: u, otp: o };
  } finally {
    clearTimeout(timer);
  }
}

/** True when a collector took the link / code (the caller must not email it). */
export const captureLink = (url: string): boolean => {
  const c = collectors.getStore();
  if (c) c.url(url);
  return Boolean(c);
};
export const captureOtp = (otp: string): boolean => {
  const c = collectors.getStore();
  if (c) c.otp(otp);
  return Boolean(c);
};
