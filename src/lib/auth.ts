import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { emailOTP, magicLink } from "better-auth/plugins";
import { getDb } from "@/db";
import * as schema from "@/db/schema";
import { sendEmailNow } from "@/server/email";
import { getBranding } from "@/server/branding";
import { captureLink, captureOtp, deliverLink } from "@/server/signin-capture";
import { composeCodeEmail, composeLinkEmail } from "@/server/signin-email";

// Only the login action (src/app/login/actions.ts) and /setup may start a sign-in: it rate-limits, and merges the
// link and the code into one email. Direct HTTP calls to the send endpoints are refused.
const SEND_PATHS = new Set(["/sign-in/magic-link", "/email-otp/send-verification-otp"]);

export const auth = betterAuth({
  database: drizzleAdapter(getDb(), { provider: "pg", schema }),
  secret: process.env.BETTER_AUTH_SECRET,
  baseURL: process.env.BETTER_AUTH_URL,
  // development only: let a phone (LAN address or https tunnel) sign in, see DEV_ORIGINS in next.config.ts
  trustedOrigins:
    process.env.NODE_ENV === "production"
      ? []
      : (process.env.DEV_ORIGINS ?? "").split(",").map((h) => h.trim()).filter(Boolean).flatMap((h) => [`http://${h}`, `https://${h}`, `http://${h}:*`]),
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.request && SEND_PATHS.has(ctx.path)) throw new APIError("FORBIDDEN", { message: "Use the sign-in form." });
    }),
  },
  plugins: [
    magicLink({
      expiresIn: 60 * 15,
      sendMagicLink: async ({ email, url, metadata }) => {
        // first-run setup asks for the link itself (no email); see src/server/signin-capture.ts
        if (deliverLink((metadata as { setupNonce?: unknown } | undefined)?.setupNonce, url)) return;
        // the login action merges the link and a code into one email
        if (captureLink(url)) return;
        const { siteName } = await getBranding();
        await sendEmailNow({ to: email, ...composeLinkEmail({ siteName, url }) });
      },
    }),
    // Same "create the user on first sign-in" behavior as the magic link, so resolveMember() treats both alike.
    emailOTP({
      otpLength: 6,
      expiresIn: 60 * 10,
      allowedAttempts: 5,
      storeOTP: "hashed",
      // the endpoints are only reachable from the login form; allow a few mistyped codes per minute per IP
      rateLimit: { window: 60, max: 10 },
      sendVerificationOTP: async ({ email, otp, type }) => {
        if (type !== "sign-in") return;
        if (captureOtp(otp)) return;
        const { siteName } = await getBranding();
        await sendEmailNow({ to: email, ...composeCodeEmail({ siteName, otp }) });
      },
    }),
    nextCookies(),
  ],
});
