"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { requireMember } from "@/server/authz";
import { pushConfigured, removePushSubscription, savePushSubscription, sendPush } from "@/server/push";
import { confirmAvatar, createAvatarUploadSlot, removeAvatar, type AvatarUploadSlot } from "@/server/avatars";
import { setPushMode, updateOwnProfile, type ActionResult } from "@/server/members";
import { scheduleGeocoding } from "@/server/geocode/schedule";

export async function saveProfile(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const m = await requireMember();
  const result = await updateOwnProfile(m.member.id, Object.fromEntries(formData));
  if (result.ok) scheduleGeocoding();
  revalidatePath("/profile");
  revalidatePath(`/members/${m.member.id}`);
  return result;
}

export async function startAvatarUploadAction(size: number): Promise<{ ok: true; slot: AvatarUploadSlot } | { ok: false; error: string }> {
  const m = await requireMember();
  const r = await createAvatarUploadSlot(m.member.id, Number(size));
  return "error" in r ? { ok: false, error: r.error } : { ok: true, slot: r };
}

export async function confirmAvatarAction(key: string): Promise<{ ok: true; photoUpdatedAt: number } | { ok: false; error: string }> {
  const m = await requireMember();
  const r = await confirmAvatar(m.member.id, m.member.id, String(key));
  revalidatePath("/profile");
  revalidatePath(`/members/${m.member.id}`);
  return r;
}

export async function removeAvatarAction(): Promise<{ ok: true }> {
  const m = await requireMember();
  await removeAvatar(m.member.id, m.member.id);
  revalidatePath("/profile");
  revalidatePath(`/members/${m.member.id}`);
  return { ok: true };
}

/* ---------------- push notifications (installed app) ---------------- */

type Result = { ok: true } | { ok: false; error: string };

export async function subscribePushAction(sub: unknown): Promise<Result> {
  const m = await requireMember();
  if (!pushConfigured()) return { ok: false, error: "Push notifications aren't set up on this server." };
  try {
    await savePushSubscription(m.member.id, sub, (await headers()).get("user-agent"));
  } catch {
    return { ok: false, error: "This device's push service isn't supported." };
  }
  return { ok: true };
}

export async function unsubscribePushAction(endpoint: string): Promise<Result> {
  const m = await requireMember();
  await removePushSubscription(m.member.id, String(endpoint ?? ""));
  return { ok: true };
}

export async function setPushModeAction(mode: string): Promise<Result> {
  const m = await requireMember();
  try {
    await setPushMode(m.member.id, mode);
  } catch {
    return { ok: false, error: "Choose one of the options." };
  }
  revalidatePath("/profile");
  return { ok: true };
}

export async function sendTestPushAction(): Promise<Result> {
  const m = await requireMember();
  const ok = await sendPush(m.member.id, {
    title: "Test notification",
    body: "Push notifications are working on this device.",
    url: "/profile",
    tag: "test",
  });
  return ok ? { ok: true } : { ok: false, error: "No device accepted the test. Turn notifications off and on again." };
}
