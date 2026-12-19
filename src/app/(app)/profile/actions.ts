"use server";

import { revalidatePath } from "next/cache";
import { requireMember } from "@/server/authz";
import { confirmAvatar, createAvatarUploadSlot, removeAvatar, type AvatarUploadSlot } from "@/server/avatars";
import { updateOwnProfile, type ActionResult } from "@/server/members";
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
