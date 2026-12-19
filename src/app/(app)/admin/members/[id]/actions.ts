"use server";

import { revalidatePath } from "next/cache";
import { requireOfficer } from "@/server/authz";
import { removeAvatar } from "@/server/avatars";
import { scheduleGeocoding } from "@/server/geocode/schedule";
import { officerAddEmail, officerRemoveEmail, officerUpdateMember, type ActionResult } from "@/server/members";

export async function saveMember(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const m = await requireOfficer();
  const { id, ...rest } = Object.fromEntries(fd);
  const r = await officerUpdateMember(m.member.id, String(id), rest);
  if (r.ok) scheduleGeocoding();
  revalidatePath("/admin/members");
  revalidatePath(`/admin/members/${id}`);
  return r;
}

export async function addEmail(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const m = await requireOfficer();
  const id = String(fd.get("id"));
  const r = await officerAddEmail(m.member.id, id, String(fd.get("email") ?? ""), String(fd.get("kind") ?? "personal"));
  revalidatePath(`/admin/members/${id}`);
  return r.ok ? { ok: true, message: "Added" } : r;
}

export async function removeEmail(fd: FormData) {
  const m = await requireOfficer();
  const id = String(fd.get("id"));
  await officerRemoveEmail(m.member.id, id, String(fd.get("emailId")));
  revalidatePath(`/admin/members/${id}`);
}

/** Moderation: clear a member's profile photo. */
export async function removeMemberPhoto(fd: FormData) {
  const m = await requireOfficer();
  const id = String(fd.get("id"));
  if (!/^[0-9a-f-]{36}$/i.test(id)) return;
  await removeAvatar(m.member.id, id);
  revalidatePath(`/admin/members/${id}`);
  revalidatePath(`/members/${id}`);
}
