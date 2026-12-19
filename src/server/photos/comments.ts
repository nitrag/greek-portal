import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { photoComments, photos } from "@/db/schema";
import { isUuid, MAX_COMMENT_LENGTH } from "@/lib/photos";
import { audit } from "@/server/audit";
import { isFeatureEnabled } from "@/server/features";
import { createNotifications, notificationAudience } from "@/server/notifications";
import { markViewed } from "@/server/reads";
import { PhotoError } from "./write";
import type { Caller } from "./read";

/** Mark the caller's notifications about a photo as read (they opened it). Returns how many changed. */
export async function markPhotoNotificationsRead(c: Caller, photoId: string): Promise<number> {
  if (!isUuid(photoId)) return 0;
  return markViewed(c, "photo", photoId);
}

/** Add a flat plain-text comment, then notify the photo's owner and earlier commenters. */
export async function addComment(c: Caller, photoId: string, body: string): Promise<void> {
  if (!isUuid(photoId)) throw new PhotoError("Photo not found.");
  const text = String(body ?? "").replace(/\r\n/g, "\n").trim();
  if (!text) throw new PhotoError("Write a comment first.");
  if (text.length > MAX_COMMENT_LENGTH) throw new PhotoError(`Comments can be at most ${MAX_COMMENT_LENGTH} characters.`);
  const db = getDb();
  const [photo] = await db
    .select({ id: photos.id, title: photos.title, ownerId: photos.uploaderId })
    .from(photos)
    .where(and(eq(photos.id, photoId), eq(photos.status, "active")))
    .limit(1);
  if (!photo) throw new PhotoError("Photo not found.");
  // earlier (visible) commenters, before inserting this one
  const earlier = await db
    .selectDistinct({ id: photoComments.authorId })
    .from(photoComments)
    .where(and(eq(photoComments.photoId, photoId), eq(photoComments.hidden, false)));
  const [row] = await db.insert(photoComments).values({ photoId, authorId: c.memberId, body: text }).returning({ id: photoComments.id });
  await notifyPhotoComment({
    photo,
    commentId: row.id,
    actorId: c.memberId,
    body: text,
    audience: [photo.ownerId, ...earlier.map((e) => e.id)],
  });
}

/** Officers hide (or restore) a comment; audited. */
export async function setCommentHidden(c: Caller, commentId: string, hidden: boolean): Promise<void> {
  if (!c.isOfficer) throw new PhotoError("Only officers can hide comments.");
  if (!isUuid(commentId)) throw new PhotoError("Comment not found.");
  await getDb().transaction(async (tx) => {
    const done = await tx
      .update(photoComments)
      .set({ hidden, hiddenBy: hidden ? c.memberId : null })
      .where(eq(photoComments.id, commentId))
      .returning({ id: photoComments.id, photoId: photoComments.photoId });
    if (!done.length) throw new PhotoError("Comment not found.");
    await audit(tx, { actorId: c.memberId, action: hidden ? "photo_comment.hide" : "photo_comment.unhide", tableName: "photo_comments", rowId: commentId });
  });
}

/**
 * In-app notification for everyone involved with a photo except the commenter: the owner and earlier commenters.
 * Delivery (push, then email) happens in the notify cron. Best effort: never throws.
 */
export async function notifyPhotoComment(i: {
  photo: { id: string; title: string; ownerId: string };
  commentId: string;
  actorId: string;
  body: string;
  audience: string[];
}): Promise<void> {
  try {
    if (!(await isFeatureEnabled("gallery"))) return; // no notifications while the gallery is off
    const ids = await notificationAudience({ officersOnly: false, ids: i.audience, exclude: [i.actorId] });
    await createNotifications(
      ids.map((memberId) => ({ memberId, kind: "photo_comment" as const, photoId: i.photo.id, photoCommentId: i.commentId, actorId: i.actorId })),
    );
  } catch (e) {
    console.error("photo comment notification failed", e);
  }
}
