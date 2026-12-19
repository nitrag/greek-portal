import { randomUUID } from "node:crypto";
import { and, asc, eq, inArray, lt, sql } from "drizzle-orm";
import { getDb, type Db, type Tx } from "@/db";
import { attachments, channels, posts, threads } from "@/db/schema";
import {
  cleanFilename,
  effectiveMime,
  isDisplayableImage,
  MAX_FILES_PER_POST,
  safeKeyName,
  validateCount,
  validateFile,
  type AttachmentView,
  type FileMeta,
} from "@/lib/attachments";
import { deleteObject, headObjectSize, presignGet, presignPut } from "@/server/storage";
import { canSeePost, canSeeThread, DiscussionError, type Caller } from "./visibility";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (s: string) => UUID_RE.test(s);

/** Pending (not yet attached) slots one person may hold at a time: stops slot-farming. */
const MAX_OUTSTANDING_PENDING = 40;
export const PENDING_TTL_HOURS = 24;

export type UploadSlot = { id: string; url: string; headers: Record<string, string> };

/** Validate files, record `pending` rows and return presigned PUT URLs. */
export async function createUploadSlots(c: Caller, files: FileMeta[], existingCount = 0): Promise<UploadSlot[]> {
  if (!files.length) throw new DiscussionError("Choose at least one file.");
  const countErr = validateCount(Math.max(0, existingCount), files.length);
  if (countErr) throw new DiscussionError(countErr);
  for (const f of files) {
    const err = validateFile(f);
    if (err) throw new DiscussionError(err);
  }
  const db = getDb();
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(attachments)
    .where(and(eq(attachments.uploadedBy, c.memberId), eq(attachments.status, "pending")));
  if (n + files.length > MAX_OUTSTANDING_PENDING) {
    throw new DiscussionError("Too many unattached uploads. Post what you have first and try again later.");
  }

  const now = new Date();
  const yyyy = now.getUTCFullYear();
  const mm = String(now.getUTCMonth() + 1).padStart(2, "0");
  const rows = files.map((f) => ({
    storagePath: `posts/${yyyy}/${mm}/${randomUUID()}/${safeKeyName(f.name)}`,
    filename: cleanFilename(f.name),
    mimeType: effectiveMime(f),
    size: f.size,
    uploadedBy: c.memberId,
  }));
  const inserted = await db.insert(attachments).values(rows).returning({ id: attachments.id, storagePath: attachments.storagePath });
  return Promise.all(
    inserted.map(async (r, i) => ({
      id: r.id,
      url: await presignPut(r.storagePath, rows[i].mimeType, rows[i].size),
      headers: { "Content-Type": rows[i].mimeType },
    })),
  );
}

type PendingRow = typeof attachments.$inferSelect;

/**
 * Pre-transaction check: every id is the caller's own pending upload and the object really exists
 * in storage with the declared size. `alreadyAttached` counts files the post keeps.
 */
export async function prepareAttachments(c: Caller, ids: string[] | undefined, alreadyAttached = 0): Promise<PendingRow[]> {
  const unique = [...new Set(ids ?? [])];
  if (!unique.length) return [];
  if (alreadyAttached + unique.length > MAX_FILES_PER_POST) {
    throw new DiscussionError(`A post can have at most ${MAX_FILES_PER_POST} attachments.`);
  }
  if (!unique.every(isUuid)) throw new DiscussionError("An attachment is invalid. Remove it and try again.");
  const rows = await getDb()
    .select()
    .from(attachments)
    .where(and(inArray(attachments.id, unique), eq(attachments.uploadedBy, c.memberId), eq(attachments.status, "pending")));
  if (rows.length !== unique.length) throw new DiscussionError("An attachment is no longer available. Remove it and upload it again.");
  for (const r of rows) {
    const size = await headObjectSize(r.storagePath);
    if (size === null) throw new DiscussionError(`${r.filename} has not finished uploading.`);
    if (size !== r.size) throw new DiscussionError(`${r.filename} did not upload correctly. Remove it and try again.`);
  }
  return rows;
}

/** In the post's transaction: flip prepared rows to `attached`. Throws (rolling back) on a race. */
export async function commitAttachments(tx: Tx, rows: PendingRow[], threadId: string, postId: string) {
  if (!rows.length) return;
  const done = await tx
    .update(attachments)
    .set({ status: "attached", postId, threadId })
    .where(and(inArray(attachments.id, rows.map((r) => r.id)), eq(attachments.status, "pending")))
    .returning({ id: attachments.id });
  if (done.length !== rows.length) throw new DiscussionError("An attachment is no longer available. Try again.");
}

/** Soft-remove (status only; the object stays in the bucket). Caller must already be allowed to edit the post. */
export async function removeAttachments(tx: Tx, c: Caller, postId: string, ids: string[]): Promise<number> {
  const valid = [...new Set(ids)].filter(isUuid);
  if (!valid.length) return 0;
  const done = await tx
    .update(attachments)
    .set({ status: "removed", removedAt: new Date(), removedBy: c.memberId })
    .where(and(inArray(attachments.id, valid), eq(attachments.postId, postId), eq(attachments.status, "attached")))
    .returning({ id: attachments.id });
  return done.length;
}

/** Attached files per post, for posts the caller is already allowed to see. */
export async function attachmentsByPost(db: Db | Tx, postIds: string[]): Promise<Map<string, AttachmentView[]>> {
  const map = new Map<string, AttachmentView[]>();
  if (!postIds.length) return map;
  const rows = await db
    .select({ postId: attachments.postId, id: attachments.id, filename: attachments.filename, mimeType: attachments.mimeType, size: attachments.size })
    .from(attachments)
    .where(and(inArray(attachments.postId, postIds), eq(attachments.status, "attached")))
    .orderBy(asc(attachments.createdAt), asc(attachments.filename));
  for (const r of rows) {
    const list = map.get(r.postId!) ?? [];
    list.push({ id: r.id, filename: r.filename, mimeType: r.mimeType, size: r.size });
    map.set(r.postId!, list);
  }
  return map;
}

function contentDisposition(kind: "inline" | "attachment", filename: string) {
  const ascii = filename.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return `${kind}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename).replace(/['()*]/g, (ch) => "%" + ch.charCodeAt(0).toString(16).toUpperCase())}`;
}

/**
 * Presigned download URL if (and only if) the caller may see the post the file is on.
 * Same rules as the thread view: hidden post -> officers; officers-only thread/channel -> officers.
 * Returns null for anything else (callers answer 404).
 */
export async function getDownloadUrl(c: Caller, attachmentId: string): Promise<string | null> {
  if (!isUuid(attachmentId)) return null;
  const [row] = await getDb()
    .select({ a: attachments, post: posts, thread: threads, channel: channels })
    .from(attachments)
    .innerJoin(posts, eq(posts.id, attachments.postId))
    .innerJoin(threads, eq(threads.id, posts.threadId))
    .innerJoin(channels, eq(channels.id, threads.channelId))
    .where(and(eq(attachments.id, attachmentId), eq(attachments.status, "attached")))
    .limit(1);
  if (!row) return null;
  if (!canSeeThread(c, row.channel, row.thread) || !canSeePost(c, row.post)) return null;
  const image = isDisplayableImage(row.a.mimeType);
  return presignGet(row.a.storagePath, {
    contentType: row.a.mimeType,
    contentDisposition: contentDisposition(image ? "inline" : "attachment", row.a.filename),
  });
}

/** Pending rows older than the TTL were never attached: delete their objects and mark them removed. */
export async function cleanupPendingAttachments(limit = 500): Promise<{ removed: number; failed: number }> {
  const db = getDb();
  const cutoff = new Date(Date.now() - PENDING_TTL_HOURS * 3600_000);
  const stale = await db
    .select({ id: attachments.id, path: attachments.storagePath })
    .from(attachments)
    .where(and(eq(attachments.status, "pending"), lt(attachments.createdAt, cutoff)))
    .limit(limit);
  let removed = 0;
  let failed = 0;
  for (const r of stale) {
    try {
      await deleteObject(r.path);
      await db
        .update(attachments)
        .set({ status: "removed", removedAt: new Date() })
        .where(and(eq(attachments.id, r.id), eq(attachments.status, "pending")));
      removed++;
    } catch {
      failed++; // leave pending: retried on the next run
    }
  }
  return { removed, failed };
}
