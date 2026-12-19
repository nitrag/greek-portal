import { randomUUID } from "node:crypto";
import { and, eq, gt, inArray, isNull, lt, sql } from "drizzle-orm";
import { getDb, type Tx } from "@/db";
import { notifications, photos, photoTags, tags } from "@/db/schema";
import { normalizeLocalDateTime, type PhotoDateSource } from "@/lib/photo-date";
import {
  isUuid,
  MAX_DERIVED_BYTES,
  MAX_ORIGINAL_BYTES,
  MAX_THUMB_BYTES,
  MAX_TITLE_LENGTH,
  DISPLAY_MAX_EDGE,
  originalMime,
  photoExtension,
  photoKeyDir,
  validateOriginal,
} from "@/lib/photos";
import { normalizeTagList, tagSlug } from "@/lib/tags";
import { audit } from "@/server/audit";
import { isFeatureEnabled } from "@/server/features";
import { createNotifications, notificationAudience } from "@/server/notifications";
import { IMMUTABLE_IMAGE_CACHE_CONTROL, deleteObject, headObjectSize, presignPut } from "@/server/storage";
import { appTz, type Caller } from "./read";

export class PhotoError extends Error {}

/** Slots one person may hold at a time (pending = uploaded but not confirmed). Stops slot-farming. */
const MAX_OUTSTANDING_PENDING = 150;
export const PENDING_TTL_HOURS = 24;

export type PhotoUploadInput = {
  filename: string;
  size: number;
  type: string;
  displaySize: number;
  displayWidth: number;
  displayHeight: number;
  thumbSize: number;
  title: string;
  takenAtLocal: string;
  source: PhotoDateSource;
  cameraMake?: string | null;
  cameraModel?: string | null;
};

export type Slot = { url: string; headers: Record<string, string> };
export type PhotoUploadSlots = { id: string; original: Slot; display: Slot; thumb: Slot };

const cleanTitle = (t: unknown) => String(t ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, MAX_TITLE_LENGTH);
const cleanName = (n: string) =>
  (n.split(/[\\/]/).pop() ?? "").replace(/[\u0000-\u001f\u007f"]/g, "").trim().slice(0, 150) || "photo";
const cleanCamera = (s: unknown) => {
  const v = String(s ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 60);
  return v || null;
};
const posInt = (n: unknown, max: number) => Number.isInteger(n) && (n as number) > 0 && (n as number) <= max;

/** Validate one photo, record a `pending` row and return presigned PUT URLs for its three objects. */
export async function createPhotoUpload(c: Caller, input: PhotoUploadInput): Promise<PhotoUploadSlots> {
  const err = validateOriginal({ name: input.filename, size: input.size, type: input.type });
  if (err) throw new PhotoError(err);
  const mime = originalMime({ name: input.filename, size: input.size, type: input.type })!;
  if (!posInt(input.displaySize, MAX_DERIVED_BYTES) || !posInt(input.thumbSize, MAX_THUMB_BYTES)) {
    throw new PhotoError("The resized photo is invalid. Try again.");
  }
  if (!posInt(input.displayWidth, DISPLAY_MAX_EDGE) || !posInt(input.displayHeight, DISPLAY_MAX_EDGE)) {
    throw new PhotoError("The resized photo has invalid dimensions.");
  }
  const local = normalizeLocalDateTime(input.takenAtLocal);
  if (!local) throw new PhotoError("The photo date is invalid.");
  if (!["exif", "filename", "modified", "manual"].includes(input.source)) throw new PhotoError("The photo date source is invalid.");

  const db = getDb();
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(photos)
    .where(and(eq(photos.uploaderId, c.memberId), eq(photos.status, "pending")));
  if (n >= MAX_OUTSTANDING_PENDING) throw new PhotoError("Too many unfinished uploads. Try again later.");

  const id = randomUUID();
  const dir = photoKeyDir(id, new Date());
  const ext = photoExtension(input.filename);
  const keys = { original: `${dir}/original.${ext}`, display: `${dir}/display.jpg`, thumb: `${dir}/thumb.jpg` };
  await db.insert(photos).values({
    id,
    uploaderId: c.memberId,
    title: cleanTitle(input.title),
    takenAt: sql`(${local}::timestamp at time zone ${appTz()})`,
    takenAtSource: input.source,
    originalKey: keys.original,
    originalFilename: cleanName(input.filename),
    originalMime: mime,
    originalSize: input.size,
    displayKey: keys.display,
    displayWidth: input.displayWidth,
    displayHeight: input.displayHeight,
    thumbKey: keys.thumb,
    cameraMake: cleanCamera(input.cameraMake),
    cameraModel: cleanCamera(input.cameraModel),
    status: "pending",
  });
  const slot = async (key: string, type: string, size: number, cacheable = false): Promise<Slot> => ({
    url: await presignPut(key, type, size, cacheable ? { cacheControl: IMMUTABLE_IMAGE_CACHE_CONTROL } : {}),
    headers: cacheable ? { "Content-Type": type, "Cache-Control": IMMUTABLE_IMAGE_CACHE_CONTROL } : { "Content-Type": type },
  });
  return {
    id,
    original: await slot(keys.original, mime, input.size),
    display: await slot(keys.display, "image/jpeg", input.displaySize, true),
    thumb: await slot(keys.thumb, "image/jpeg", input.thumbSize, true),
  };
}

/** Find-or-create tags (case-insensitive) and return their ids. */
async function ensureTags(tx: Tx, names: string[], createdBy: string): Promise<string[]> {
  if (!names.length) return [];
  for (const name of names) {
    await tx.insert(tags).values({ name, slug: tagSlug(name), createdBy }).onConflictDoNothing({ target: tags.slug });
  }
  const rows = await tx.select({ id: tags.id }).from(tags).where(inArray(tags.slug, names.map(tagSlug)));
  return rows.map((r) => r.id);
}

async function setTags(tx: Tx, photoId: string, names: string[], by: string) {
  const ids = await ensureTags(tx, names, by);
  await tx.delete(photoTags).where(eq(photoTags.photoId, photoId));
  if (ids.length) await tx.insert(photoTags).values(ids.map((tagId) => ({ photoId, tagId })));
}

/** After the three browser PUTs: verify the objects exist, then publish the photo with its tags. */
export async function confirmPhotoUpload(c: Caller, id: string, tagNames: string[]): Promise<void> {
  if (!isUuid(id)) throw new PhotoError("Invalid photo.");
  const db = getDb();
  const [row] = await db
    .select()
    .from(photos)
    .where(and(eq(photos.id, id), eq(photos.uploaderId, c.memberId), eq(photos.status, "pending")))
    .limit(1);
  if (!row) throw new PhotoError("This upload is no longer available. Upload the photo again.");
  const [o, d, t] = await Promise.all([headObjectSize(row.originalKey), headObjectSize(row.displayKey), headObjectSize(row.thumbKey)]);
  if (o === null || d === null || t === null) throw new PhotoError(`${row.originalFilename} has not finished uploading.`);
  if (o !== row.originalSize || o > MAX_ORIGINAL_BYTES) throw new PhotoError(`${row.originalFilename} did not upload correctly.`);
  const names = normalizeTagList(Array.isArray(tagNames) ? tagNames : []);
  await db.transaction(async (tx) => {
    const done = await tx
      .update(photos)
      .set({ status: "active", updatedAt: new Date() })
      .where(and(eq(photos.id, id), eq(photos.status, "pending")))
      .returning({ id: photos.id });
    if (!done.length) throw new PhotoError("This upload is no longer available. Upload the photo again.");
    await setTags(tx, id, names, c.memberId);
  });
  await notifyPhotoUpload(c.memberId, id);
}

/** Uploads by one member this close together are announced as one notification ("added 12 photos"). */
const UPLOAD_BATCH_MS = 10 * 60_000;

/**
 * `photo_upload` for members whose email or push mode is "All", only while the gallery is on. A member who already
 * has an undelivered upload notification from the same uploader in the last 10 minutes gets no second one.
 * Best effort: never throws.
 */
async function notifyPhotoUpload(uploaderId: string, photoId: string): Promise<void> {
  try {
    if (!(await isFeatureEnabled("gallery"))) return;
    const audience = await notificationAudience({ officersOnly: false, allModeOnly: true, exclude: [uploaderId] });
    if (!audience.length) return;
    const pending = await getDb()
      .select({ memberId: notifications.memberId })
      .from(notifications)
      .where(
        and(
          eq(notifications.kind, "photo_upload"),
          eq(notifications.actorId, uploaderId),
          isNull(notifications.dispatchedAt),
          gt(notifications.createdAt, new Date(Date.now() - UPLOAD_BATCH_MS)),
        ),
      );
    const has = new Set(pending.map((p) => p.memberId));
    await createNotifications(
      audience.filter((m) => !has.has(m)).map((memberId) => ({ memberId, kind: "photo_upload" as const, photoId, actorId: uploaderId })),
    );
  } catch (e) {
    console.error("photo upload notification failed", e);
  }
}

export type PhotoEdit = { title: string; takenAtLocal: string; tags: string[] };

/** Owner edits title, date and tags. A changed date is recorded as set by hand. */
export async function updatePhoto(c: Caller, id: string, edit: PhotoEdit): Promise<void> {
  if (!isUuid(id)) throw new PhotoError("Photo not found.");
  const local = normalizeLocalDateTime(edit.takenAtLocal);
  if (!local) throw new PhotoError("The photo date is invalid.");
  const names = normalizeTagList(Array.isArray(edit.tags) ? edit.tags : []);
  await getDb().transaction(async (tx) => {
    const [cur] = await tx
      .select({
        uploaderId: photos.uploaderId,
        local: sql<string>`to_char(${photos.takenAt} at time zone ${appTz()}, 'YYYY-MM-DD"T"HH24:MI')`,
      })
      .from(photos)
      .where(and(eq(photos.id, id), eq(photos.status, "active")))
      .for("update");
    if (!cur) throw new PhotoError("Photo not found.");
    if (cur.uploaderId !== c.memberId) throw new PhotoError("You can only edit your own photos.");
    const dateChanged = cur.local !== local.slice(0, 16);
    await tx
      .update(photos)
      .set({
        title: cleanTitle(edit.title),
        updatedAt: new Date(),
        ...(dateChanged ? { takenAt: sql`(${local}::timestamp at time zone ${appTz()})`, takenAtSource: "manual" } : {}),
      })
      .where(eq(photos.id, id));
    await setTags(tx, id, names, c.memberId);
  });
}

/** Owner deletes their photo, or an officer removes anyone's (audited). The three objects are deleted. */
export async function removePhoto(c: Caller, id: string): Promise<void> {
  if (!isUuid(id)) throw new PhotoError("Photo not found.");
  const row = await getDb().transaction(async (tx) => {
    const [p] = await tx
      .select()
      .from(photos)
      .where(and(eq(photos.id, id), eq(photos.status, "active")))
      .for("update");
    if (!p) throw new PhotoError("Photo not found.");
    const own = p.uploaderId === c.memberId;
    if (!own && !c.isOfficer) throw new PhotoError("You can only delete your own photos.");
    await tx.update(photos).set({ status: "removed", removedBy: c.memberId, removedAt: new Date(), updatedAt: new Date() }).where(eq(photos.id, id));
    await audit(tx, {
      actorId: c.memberId,
      action: own ? "photo.delete" : "photo.remove",
      tableName: "photos",
      rowId: id,
      oldValue: { uploaderId: p.uploaderId, title: p.title, filename: p.originalFilename },
    });
    return p;
  });
  await Promise.all([row.originalKey, row.displayKey, row.thumbKey].map((k) => deleteObject(k).catch((e) => console.error("photo object delete failed", e))));
}

/** Pending photos older than the TTL never confirmed: delete their objects and rows. */
export async function cleanupPendingPhotos(limit = 500): Promise<{ removed: number; failed: number }> {
  const db = getDb();
  const cutoff = new Date(Date.now() - PENDING_TTL_HOURS * 3600_000);
  const rows = await db
    .select({ id: photos.id, o: photos.originalKey, d: photos.displayKey, t: photos.thumbKey })
    .from(photos)
    .where(and(eq(photos.status, "pending"), lt(photos.createdAt, cutoff)))
    .limit(limit);
  let removed = 0;
  let failed = 0;
  for (const r of rows) {
    try {
      await Promise.all([r.o, r.d, r.t].map((k) => deleteObject(k)));
      await db.delete(photos).where(and(eq(photos.id, r.id), eq(photos.status, "pending")));
      removed++;
    } catch {
      failed++; // stays pending: retried on the next run
    }
  }
  return { removed, failed };
}
