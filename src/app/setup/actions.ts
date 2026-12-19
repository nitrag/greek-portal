"use server";

import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { expectLink } from "@/server/signin-capture";
import { createFirstAdmin, needsSetup, setupInputSchema, setupTokenOk, SetupClosedError } from "@/server/setup";

export type SetupFields = { firstName: string; lastName: string; email: string; siteName: string };
export type SetupResult = { ok: true; signInPath: string } | { ok: false; error: string; fields: SetupFields };

const CLOSED = "Setup is already complete. Sign in instead.";
const AFTER_SETUP = "/admin/settings/branding?welcome=1";

export async function createAdminAction(_prev: SetupResult | null, formData: FormData): Promise<SetupResult> {
  const str = (k: string) => (typeof formData.get(k) === "string" ? (formData.get(k) as string) : "");
  // echoed back on errors: React resets uncontrolled form fields after an action
  const fields: SetupFields = { firstName: str("firstName"), lastName: str("lastName"), email: str("email"), siteName: str("siteName") };
  const fail = (error: string): SetupResult => ({ ok: false, error, fields });
  if (!(await needsSetup())) return fail(CLOSED);
  if (!setupTokenOk(formData.get("setupToken"))) return fail("That setup token is not correct.");
  const parsed = setupInputSchema.safeParse({
    firstName: formData.get("firstName"),
    lastName: formData.get("lastName"),
    email: formData.get("email"),
    siteName: formData.get("siteName") || undefined,
  });
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Check the form and try again.");

  try {
    await createFirstAdmin(parsed.data);
  } catch (e) {
    if (e instanceof SetupClosedError) return fail(CLOSED);
    console.error("setup failed", e instanceof Error ? e.message : "unknown error");
    return fail("Could not create the administrator. Check the server log and try again.");
  }

  // Sign in without email: ask Better Auth for a magic link and keep the URL. The browser opens Better Auth's
  // own verify endpoint, which creates the user + session and sets the session cookie.
  const { email, firstName, lastName } = parsed.data;
  const pending = expectLink();
  try {
    await auth.api.signInMagicLink({
      headers: await headers(),
      body: { email, name: `${firstName} ${lastName}`, callbackURL: AFTER_SETUP, metadata: { setupNonce: pending.nonce } },
    });
    const url = await pending.link;
    if (!url) throw new Error("no link");
    const u = new URL(url); // relative, so the session cookie lands on the host the browser is using
    return { ok: true, signInPath: u.pathname + u.search };
  } catch {
    pending.cancel();
    return fail("The administrator was created, but automatic sign-in failed. Go to the sign-in page and request an email link.");
  }
}
