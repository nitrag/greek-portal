import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { members, memberEmails, notificationPrefs, notifications, photoComments, photos } from "@/db/schema";
import { DEFAULT_NOTIFICATION_MODE } from "@/lib/notification-modes";
import { isUuid, MAX_COMMENT_LENGTH } from "@/lib/photos";
import { audit } from "@/server/audit";
import { nameSql } from "@/server/discussion/read";
import { enqueueEmails } from "@/server/email";
import { getBranding } from "@/server/branding";
import { isFeatureEnabled } from "@/server/features";
import { PhotoError } from "./write";
import type { Caller } from "./read";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const baseUrl = () => (process.env.BETTER_AUTH_URL || "http://localhost:3100").replace(/\/$/, "");

/** Mark the caller's notifications about a photo as read (they opened it). Returns how many changed. */
export async function markPhotoNotificationsRead(c: Caller, photoId: string): Promise<number> {
  if (!isUuid(photoId)) return 0;
  const done = await getDb()
    .update(notifications)
    .set({ readAt: new Date() })
    .where(and(eq(notifications.memberId, c.memberId), eq(notifications.photoId, photoId), sql`${notifications.readAt} is null`))
    .returning({ id: notifications.id });
  return done.length;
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
 * In-app notification + email for everyone involved with a photo except the commenter: the owner and
 * earlier commenters. A photo comment counts as a mention: email goes to everyone whose mode is not `off`.
 * Best effort: never throws.
 */
export async function notifyPhotoComment(i: {
  photo: { id: string; title: string; ownerId: string };
  commentId: string;
  actorId: string;
  body: string;
  audience: string[];
}): Promise<void> {
  try {
    if (!(await isFeatureEnabled("gallery"))) return; // no in-app or email notifications while the gallery is off
    const db = getDb();
    const ids = [...new Set(i.audience)].filter((id) => id !== i.actorId);
    if (!ids.length) return;
    const eligible = await db.select({ id: members.id }).from(members).where(and(inArray(members.id, ids), eq(members.status, "active")));
    const rIds = eligible.map((e) => e.id);
    if (!rIds.length) return;
    await db.insert(notifications).values(rIds.map((memberId) => ({ memberId, kind: "photo_comment", photoId: i.photo.id, actorId: i.actorId })));

    const prefs = new Map((await db.select().from(notificationPrefs).where(inArray(notificationPrefs.memberId, rIds))).map((p) => [p.memberId, p.mode]));
    const emails = new Map<string, string>();
    const rows = await db
      .select({ memberId: memberEmails.memberId, email: memberEmails.email })
      .from(memberEmails)
      .where(inArray(memberEmails.memberId, rIds))
      .orderBy(sql`${memberEmails.isPrimary} desc, (${memberEmails.kind} = 'login') desc`, asc(memberEmails.email));
    for (const r of rows) if (!emails.has(r.memberId)) emails.set(r.memberId, r.email);
    const { siteName } = await getBranding();
    const [actor] = await db.select({ name: nameSql }).from(members).where(eq(members.id, i.actorId));
    const actorName = actor?.name ?? "Someone";
    const label = i.photo.title.trim() || "a photo";
    const url = `${baseUrl()}/gallery?photo=${i.photo.id}`;
    const excerpt = i.body.replace(/\s+/g, " ").slice(0, 300);

    const mails = rIds.flatMap((id) => {
      const to = emails.get(id);
      if (!to || (prefs.get(id) ?? DEFAULT_NOTIFICATION_MODE) === "off") return [];
      const what = id === i.photo.ownerId ? `${actorName} commented on your photo` : `${actorName} also commented on a photo you commented on`;
      return [
        {
          to,
          subject: `New comment on ${i.photo.title.trim() ? `"${i.photo.title.trim()}"` : "a gallery photo"}`,
          text: `${what}${i.photo.title.trim() ? ` "${label}"` : ""}.\n\n${excerpt}\n\nView it: ${url}\n\nYou can change email notifications in your profile.\n\n${siteName}`,
          html: `<p>${esc(what)}${i.photo.title.trim() ? ` <strong>${esc(label)}</strong>` : ""}.</p><blockquote style="color:#444;border-left:3px solid #ccc;margin:0;padding-left:12px">${esc(excerpt)}</blockquote><p><a href="${esc(url)}">View the photo</a></p><p style="color:#666;font-size:12px">You can change email notifications in your profile. Sent by ${esc(siteName)}.</p>`,
        },
      ];
    });
    await enqueueEmails(mails);
  } catch (e) {
    console.error("photo comment notification failed", e);
  }
}
