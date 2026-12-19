import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { members } from "@/db/schema";
import { AVATAR_MAX_BYTES, avatarKeyPrefix, isAvatarKeyFor } from "@/lib/avatar";
import { audit } from "./audit";
import { IMMUTABLE_IMAGE_CACHE_CONTROL, deleteObject, headObjectSize, presignGetDaily, presignPut } from "./storage";

export type AvatarUploadSlot = { key: string; url: string; headers: Record<string, string> };

/** Presigned PUT for a new avatar (a 512x512 JPEG the browser already resized). */
export async function createAvatarUploadSlot(memberId: string, size: number): Promise<AvatarUploadSlot | { error: string }> {
  if (!Number.isFinite(size) || size <= 0) return { error: "The photo is empty." };
  if (size > AVATAR_MAX_BYTES) return { error: "The photo is larger than 2 MB." };
  const key = `${avatarKeyPrefix(memberId)}${randomUUID()}.jpg`;
  return { key, url: await presignPut(key, "image/jpeg", Math.floor(size), { cacheControl: IMMUTABLE_IMAGE_CACHE_CONTROL }),
    headers: { "Content-Type": "image/jpeg", "Cache-Control": IMMUTABLE_IMAGE_CACHE_CONTROL },
  };
}

/** After the browser PUT: verify the object exists under the caller's own prefix, then switch to it. */
export async function confirmAvatar(
  actorId: string,
  memberId: string,
  key: string,
): Promise<{ ok: true; photoUpdatedAt: number } | { ok: false; error: string }> {
  if (!isAvatarKeyFor(memberId, key)) return { ok: false, error: "Invalid photo." };
  const size = await headObjectSize(key);
  if (size === null) return { ok: false, error: "The photo did not finish uploading. Try again." };
  if (size > AVATAR_MAX_BYTES) {
    await deleteObject(key).catch(() => {});
    return { ok: false, error: "The photo is larger than 2 MB." };
  }
  const now = new Date();
  const old = await getDb().transaction(async (tx) => {
    const [before] = await tx.select({ k: members.photoKey }).from(members).where(eq(members.id, memberId)).for("update");
    await tx.update(members).set({ photoKey: key, photoUpdatedAt: now, updatedBy: actorId }).where(eq(members.id, memberId));
    await audit(tx, { actorId, action: "profile.photo_set", tableName: "members", rowId: memberId });
    return before?.k ?? null;
  });
  if (old && old !== key) await deleteObject(old).catch(() => {}); // avatars are not records
  return { ok: true, photoUpdatedAt: now.getTime() };
}

/** Clear a member's photo (their own, or an officer moderating). */
export async function removeAvatar(actorId: string, memberId: string): Promise<void> {
  const old = await getDb().transaction(async (tx) => {
    const [before] = await tx.select({ k: members.photoKey }).from(members).where(eq(members.id, memberId)).for("update");
    if (!before?.k) return null;
    await tx.update(members).set({ photoKey: null, photoUpdatedAt: null, updatedBy: actorId }).where(eq(members.id, memberId));
    await audit(tx, { actorId, action: actorId === memberId ? "profile.photo_remove" : "profile.photo_moderate", tableName: "members", rowId: memberId });
    return before.k;
  });
  if (old) await deleteObject(old).catch(() => {});
}

/** Presigned GET for a visible avatar, or null (no photo / not visible to this caller). */
export async function getAvatarUrl(caller: { isOfficer: boolean }, memberId: string): Promise<string | null> {
  const [a] = await getDb()
    .select({ k: members.photoKey, status: members.status })
    .from(members)
    .where(eq(members.id, memberId))
    .limit(1);
  if (!a?.k) return null;
  if (a.status !== "active" && !caller.isOfficer) return null;
  return presignGetDaily(a.k, { contentType: "image/jpeg", contentDisposition: "inline" });
}
