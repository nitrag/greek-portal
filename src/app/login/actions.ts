"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { sendEmailNow } from "@/server/email";
import { getBranding } from "@/server/branding";
import { collectSignIn } from "@/server/signin-capture";
import { composeSignInEmail } from "@/server/signin-email";
import { checkSignInLimit } from "@/server/signin-limit";
import { turnstileConfig, verifyTurnstile } from "@/server/turnstile";

export type RequestSignInResult = { ok: true } | { ok: false; error: string };

/**
 * Ask Better Auth for a magic link and a 6-digit code, then send them together in one email. Unknown addresses get
 * the same response (the account is created on first sign-in, and approval is handled after).
 */
export async function requestSignInAction(input: { email: string; name?: string; turnstileToken?: string }): Promise<RequestSignInResult> {
  const parsed = z.object({ email: z.email(), name: z.string().max(200).optional(), turnstileToken: z.string().max(2048).optional() }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "Enter a valid email address." };
  const email = parsed.data.email.trim().toLowerCase();
  const name = parsed.data.name?.trim() || undefined;

  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
  // Before the rate limit, so bot traffic cannot use up a real member's sign-in allowance.
  if (turnstileConfig() && !(await verifyTurnstile(parsed.data.turnstileToken, ip))) {
    return { ok: false, error: "Could not confirm you are not a bot. Reload the page and try again." };
  }
  const limit = await checkSignInLimit(email, ip);
  if (!limit.ok) {
    const mins = Math.ceil(limit.retryAfterSeconds / 60);
    return { ok: false, error: `Too many sign-in requests. Try again in ${mins} minute${mins === 1 ? "" : "s"}.` };
  }

  try {
    const { url, otp } = await collectSignIn(async () => {
      await auth.api.signInMagicLink({ headers: h, body: { email, name, callbackURL: "/" } });
      await auth.api.sendVerificationOTP({ headers: h, body: { email, type: "sign-in" } });
    });
    const b = await getBranding();
    await sendEmailNow({ to: email, ...composeSignInEmail({ siteName: b.siteName, url, otp, primaryColor: b.primaryColor }) });
    return { ok: true };
  } catch (e) {
    console.error("sign-in request failed", e instanceof Error ? e.message : "unknown error");
    return { ok: false, error: "Could not send the email. Try again." };
  }
}
