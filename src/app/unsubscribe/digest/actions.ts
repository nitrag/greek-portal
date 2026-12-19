"use server";

import { setWeeklyDigest } from "@/server/digest";
import { verifyUnsubscribeToken } from "@/server/unsubscribe-token";

export type UnsubscribeState = { ok: true } | { ok: false; error: string } | null;

/** The confirm button on /unsubscribe/digest. The signed token is the only credential: no sign-in needed. */
export async function unsubscribeDigestAction(_prev: UnsubscribeState, formData: FormData): Promise<UnsubscribeState> {
  const memberId = verifyUnsubscribeToken(String(formData.get("t") ?? ""), "digest-unsubscribe");
  if (!memberId) return { ok: false, error: "This link has expired. Sign in to change your email settings." };
  try {
    await setWeeklyDigest(memberId, false, "unsubscribe-link");
  } catch {
    return { ok: false, error: "Something went wrong. Sign in to change your email settings." };
  }
  return { ok: true };
}
