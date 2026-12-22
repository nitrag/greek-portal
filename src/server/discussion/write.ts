import { and, eq, inArray, or, sql } from "drizzle-orm";
import { getDb, type Db, type Tx } from "@/db";
import {
  members,
  attachments,
  channels,
  memberReads,
  mentions,
  notifications,
  postRevisions,
  posts,
  reactions,
  threadReads,
  threadRevisions,
  threads,
  threadSubscriptions,
} from "@/db/schema";
import { mentionsAll, parseMentions } from "@/lib/mentions";
import { audit } from "@/server/audit";
import { commitAttachments, prepareAttachments, removeAttachments } from "./attachments";
import { notifyForPost } from "./notify";
import { autoSubscribe } from "./subscriptions";
import { markViewed } from "@/server/reads";
import { deleteObject } from "@/server/storage";
import { getChannel, isUuid } from "./read";
import {
  canSeePost,
  DiscussionError,
  officersOnly,
  REACTION_EMOJI,
  threadVisibleSql,
  type Caller,
} from "./visibility";

const MAX_TITLE = 200;
const ARCHIVED = "This channel is archived. Its threads are read-only.";
const MAX_BODY = 20_000;

function cleanTitle(t: string) {
  const s = t.trim().replace(/\s+/g, " ");
  if (!s) throw new DiscussionError("A title is required.");
  if (s.length > MAX_TITLE) throw new DiscussionError(`Title must be at most ${MAX_TITLE} characters.`);
  return s;
}
function cleanBody(b: string) {
  const s = b.trim();
  if (!s) throw new DiscussionError("Write something first.");
  if (s.length > MAX_BODY) throw new DiscussionError(`Posts are limited to ${MAX_BODY} characters.`);
  return s;
}

async function loadThread(db: Db | Tx, c: Caller, threadId: string) {
  if (!isUuid(threadId)) throw new DiscussionError("Thread not found.");
  const [row] = await db
    .select({ thread: threads, channel: channels })
    .from(threads)
    .innerJoin(channels, eq(channels.id, threads.channelId))
    .where(and(eq(threads.id, threadId), threadVisibleSql(c)))
    .limit(1);
  if (!row) throw new DiscussionError("Thread not found.");
  return row;
}

async function loadPost(db: Db | Tx, c: Caller, postId: string) {
  if (!isUuid(postId)) throw new DiscussionError("Post not found.");
  const [row] = await db.select().from(posts).where(eq(posts.id, postId)).limit(1);
  if (!row) throw new DiscussionError("Post not found.");
  const t = await loadThread(db, c, row.threadId);
  if (!canSeePost(c, row)) throw new DiscussionError("Post not found.");
  return { post: row, ...t };
}

/** Mentioned active members who can see the thread (never the actor). */
async function mentionTargets(db: Db | Tx, body: string, restricted: boolean, actorId: string) {
  const ids = parseMentions(body).map((m) => m.id).filter((id) => id !== actorId);
  if (!ids.length) return [];
  const rows = await db
    .select({ id: members.id })
    .from(members)
    .where(and(inArray(members.id, ids), eq(members.status, "active"), restricted ? eq(members.role, "officer") : undefined));
  return rows.map((r) => r.id);
}

/* ---------------- create / reply ---------------- */

export type NewThreadInput = {
  channelSlug: string;
  title: string;
  body: string;
  type?: string;
  visibility?: string;
  pinned?: boolean;
  isOfficial?: boolean;
  attachmentIds?: string[];
};

export async function createThread(c: Caller, input: NewThreadInput): Promise<{ threadId: string }> {
  const channel = await getChannel(c, input.channelSlug);
  if (!channel) throw new DiscussionError("Channel not found.");
  if (channel.archived) throw new DiscussionError(ARCHIVED);
  if (!c.isOfficer && !channel.membersCanPost) throw new DiscussionError("Only officers can start threads in this channel.");
  const title = cleanTitle(input.title);
  const body = cleanBody(input.body);

  let type = "discussion";
  let visibility = "inherit";
  let pinned = false;
  let isOfficial = false;
  if (c.isOfficer) {
    if (input.type === "announcement") type = "announcement";
    if (input.visibility === "officers") visibility = "officers";
    pinned = !!input.pinned;
    isOfficial = !!input.isOfficial;
  }
  const restricted = officersOnly(channel, { visibility });
  const db = getDb();
  const files = await prepareAttachments(c, input.attachmentIds);

  const { threadId, postId, targets } = await db.transaction(async (tx) => {
    const [t] = await tx
      .insert(threads)
      .values({ channelId: channel.id, title, type, authorId: c.memberId, visibility, pinned, isOfficial })
      .returning({ id: threads.id });
    const [p] = await tx
      .insert(posts)
      .values({ threadId: t.id, authorId: c.memberId, body, isOpening: true })
      .returning({ id: posts.id });
    await commitAttachments(tx, files, t.id, p.id);
    const targets = await mentionTargets(tx, body, restricted, c.memberId);
    if (targets.length) await tx.insert(mentions).values(targets.map((memberId) => ({ postId: p.id, memberId })));
    await tx.insert(threadReads).values({ memberId: c.memberId, threadId: t.id });
    await autoSubscribe(tx, t.id, [c.memberId], "author");
    await autoSubscribe(tx, t.id, targets, "mentioned");
    return { threadId: t.id, postId: p.id, targets };
  });

  await notifyForPost({
    thread: { id: threadId, title, type },
    postId,
    actorId: c.memberId,
    officersOnly: restricted,
    event: "new_thread",
    mentionedIds: targets,
    mentionAll: c.isOfficer && mentionsAll(body),
  });
  return { threadId };
}

export async function reply(
  c: Caller,
  input: { threadId: string; body: string; parentPostId?: string | null; attachmentIds?: string[] },
): Promise<{ postId: string }> {
  const db = getDb();
  const { thread, channel } = await loadThread(db, c, input.threadId);
  if (channel.archived) throw new DiscussionError(ARCHIVED);
  if (thread.locked && !c.isOfficer) throw new DiscussionError("This thread is locked.");
  const body = cleanBody(input.body);
  const restricted = officersOnly(channel, thread);
  const files = await prepareAttachments(c, input.attachmentIds);

  // One level of nesting: replying to a reply attaches to that reply's parent.
  let parentId: string | null = null;
  if (input.parentPostId) {
    if (!isUuid(input.parentPostId)) throw new DiscussionError("Post not found.");
    const [parent] = await db.select().from(posts).where(and(eq(posts.id, input.parentPostId), eq(posts.threadId, thread.id)));
    if (!parent || !canSeePost(c, parent)) throw new DiscussionError("The post you are replying to no longer exists.");
    parentId = parent.isOpening ? null : (parent.parentPostId ?? parent.id);
  }

  const { postId, targets } = await db.transaction(async (tx) => {
    const [p] = await tx
      .insert(posts)
      .values({ threadId: thread.id, authorId: c.memberId, body, parentPostId: parentId })
      .returning({ id: posts.id });
    await commitAttachments(tx, files, thread.id, p.id);
    await tx
      .update(threads)
      .set({ lastActivityAt: new Date(), replyCount: sql`${threads.replyCount} + 1` })
      .where(eq(threads.id, thread.id));
    const targets = await mentionTargets(tx, body, restricted, c.memberId);
    if (targets.length) await tx.insert(mentions).values(targets.map((memberId) => ({ postId: p.id, memberId })));
    await tx
      .insert(threadReads)
      .values({ memberId: c.memberId, threadId: thread.id })
      .onConflictDoUpdate({ target: [threadReads.memberId, threadReads.threadId], set: { lastReadAt: new Date() } });
    // replying (re)subscribes the replier, as on GitHub; mentioned members are subscribed unless they opted out
    await autoSubscribe(tx, thread.id, [c.memberId], "replied", { resubscribe: true });
    await autoSubscribe(tx, thread.id, targets, "mentioned");
    return { postId: p.id, targets };
  });

  await notifyForPost({
    thread: { id: thread.id, title: thread.title, type: thread.type, hidden: thread.hidden },
    postId,
    actorId: c.memberId,
    officersOnly: restricted,
    event: "reply",
    mentionedIds: targets,
    mentionAll: c.isOfficer && mentionsAll(body),
  });
  return { postId };
}

/* ---------------- edit ---------------- */

export async function editPost(
  c: Caller,
  postId: string,
  input: { body: string; title?: string; attachmentIds?: string[]; removeAttachmentIds?: string[] },
): Promise<void> {
  const db = getDb();
  const { post, thread, channel } = await loadPost(db, c, postId);
  if (post.authorId !== c.memberId && !c.isOfficer) throw new DiscussionError("You can only edit your own posts.");
  if (channel.archived) throw new DiscussionError(ARCHIVED);
  if (thread.locked && !c.isOfficer) throw new DiscussionError("This thread is locked.");
  const body = cleanBody(input.body);
  const title = post.isOpening && input.title !== undefined ? cleanTitle(input.title) : undefined;
  const bodyChanged = body !== post.body;
  const titleChanged = title !== undefined && title !== thread.title;
  const removeIds = new Set(input.removeAttachmentIds ?? []);
  const currentFiles = await db
    .select({ id: attachments.id })
    .from(attachments)
    .where(and(eq(attachments.postId, post.id), eq(attachments.status, "attached")));
  const removing = currentFiles.filter((f) => removeIds.has(f.id)).map((f) => f.id);
  const files = await prepareAttachments(c, input.attachmentIds, currentFiles.length - removing.length);
  const filesChanged = files.length > 0 || removing.length > 0;
  if (!bodyChanged && !titleChanged && !filesChanged) return;
  const restricted = officersOnly(channel, thread);

  const added = await db.transaction(async (tx) => {
    const now = new Date();
    if (titleChanged) {
      await tx.insert(threadRevisions).values({ threadId: thread.id, title: thread.title, editedBy: c.memberId, editedAt: now });
      await tx.update(threads).set({ title }).where(eq(threads.id, thread.id));
    }
    if (bodyChanged) {
      await tx.insert(postRevisions).values({ postId: post.id, body: post.body, editedBy: c.memberId, editedAt: now });
    }
    await tx.update(posts).set({ body, editedAt: now }).where(eq(posts.id, post.id));
    await removeAttachments(tx, c, post.id, removing);
    await commitAttachments(tx, files, thread.id, post.id);

    // Keep the derived mentions rows in step with the body.
    const next = await mentionTargets(tx, body, restricted, post.authorId);
    const current = (await tx.select({ id: mentions.memberId }).from(mentions).where(eq(mentions.postId, post.id))).map((r) => r.id);
    const toAdd = next.filter((id) => !current.includes(id));
    const toRemove = current.filter((id) => !next.includes(id));
    if (toAdd.length) await tx.insert(mentions).values(toAdd.map((memberId) => ({ postId: post.id, memberId })));
    if (toRemove.length) await tx.delete(mentions).where(and(eq(mentions.postId, post.id), inArray(mentions.memberId, toRemove)));
    await autoSubscribe(tx, thread.id, toAdd, "mentioned");
    return toAdd;
  });

  // only an officer's edit that newly adds @all notifies everyone
  const addedAll = c.isOfficer && mentionsAll(body) && !mentionsAll(post.body);
  if (added.length || addedAll) {
    await notifyForPost({
      thread: { id: thread.id, title: title ?? thread.title, type: thread.type, hidden: thread.hidden },
      postId: post.id,
      actorId: c.memberId,
      officersOnly: restricted,
      event: "edit",
      mentionedIds: added,
      mentionAll: addedAll,
    });
  }
}

/* ---------------- reactions / reads ---------------- */

export async function toggleReaction(c: Caller, postId: string, emoji: string): Promise<void> {
  if (!(REACTION_EMOJI as readonly string[]).includes(emoji)) throw new DiscussionError("Unknown reaction.");
  const db = getDb();
  const { post, channel } = await loadPost(db, c, postId);
  if (channel.archived) throw new DiscussionError(ARCHIVED);
  const removed = await db
    .delete(reactions)
    .where(and(eq(reactions.postId, post.id), eq(reactions.memberId, c.memberId), eq(reactions.emoji, emoji)))
    .returning({ id: reactions.id });
  if (!removed.length) {
    await db.insert(reactions).values({ postId: post.id, memberId: c.memberId, emoji }).onConflictDoNothing();
  }
}

/** Mark a thread (and the caller's notifications for it) read. */
export async function markRead(c: Caller, threadId: string): Promise<void> {
  const db = getDb();
  const { thread } = await loadThread(db, c, threadId);
  const now = new Date();
  await db
    .insert(threadReads)
    .values({ memberId: c.memberId, threadId: thread.id, lastReadAt: now })
    .onConflictDoUpdate({ target: [threadReads.memberId, threadReads.threadId], set: { lastReadAt: now } });
  await markViewed(c, "thread", thread.id);
}

/* ---------------- moderation (officers only) ---------------- */

function requireOfficerCaller(c: Caller) {
  if (!c.isOfficer) throw new DiscussionError("Only officers can do that.");
}

export async function setThreadHidden(c: Caller, threadId: string, hidden: boolean, reason?: string) {
  requireOfficerCaller(c);
  const why = reason?.trim() || null;
  if (hidden && !why) throw new DiscussionError("Give a reason for hiding.");
  const db = getDb();
  const { thread } = await loadThread(db, c, threadId);
  await db.transaction(async (tx) => {
    await tx
      .update(threads)
      .set({ hidden, hiddenBy: hidden ? c.memberId : null, hiddenReason: hidden ? why : null })
      .where(eq(threads.id, thread.id));
    await audit(tx, {
      actorId: c.memberId,
      action: hidden ? "discussion.thread.hide" : "discussion.thread.unhide",
      tableName: "threads",
      rowId: thread.id,
      oldValue: { hidden: thread.hidden, reason: thread.hiddenReason },
      newValue: { hidden, reason: why },
    });
  });
}

export async function setPostHidden(c: Caller, postId: string, hidden: boolean, reason?: string) {
  requireOfficerCaller(c);
  const why = reason?.trim() || null;
  if (hidden && !why) throw new DiscussionError("Give a reason for hiding.");
  const db = getDb();
  const { post } = await loadPost(db, c, postId);
  if (post.isOpening) throw new DiscussionError("Hide the whole thread instead of its opening post.");
  await db.transaction(async (tx) => {
    await tx
      .update(posts)
      .set({ hidden, hiddenBy: hidden ? c.memberId : null, hiddenReason: hidden ? why : null })
      .where(eq(posts.id, post.id));
    await audit(tx, {
      actorId: c.memberId,
      action: hidden ? "discussion.post.hide" : "discussion.post.unhide",
      tableName: "posts",
      rowId: post.id,
      oldValue: { hidden: post.hidden, reason: post.hiddenReason },
      newValue: { hidden, reason: why },
    });
  });
}

async function setThreadFlag(c: Caller, threadId: string, flag: "locked" | "pinned", value: boolean) {
  requireOfficerCaller(c);
  const db = getDb();
  const { thread } = await loadThread(db, c, threadId);
  await db.transaction(async (tx) => {
    await tx.update(threads).set({ [flag]: value }).where(eq(threads.id, thread.id));
    await audit(tx, {
      actorId: c.memberId,
      action: `discussion.thread.${flag === "locked" ? (value ? "lock" : "unlock") : value ? "pin" : "unpin"}`,
      tableName: "threads",
      rowId: thread.id,
      oldValue: { [flag]: thread[flag] },
      newValue: { [flag]: value },
    });
  });
}
export const setThreadLocked = (c: Caller, threadId: string, locked: boolean) => setThreadFlag(c, threadId, "locked", locked);
export const setThreadPinned = (c: Caller, threadId: string, pinned: boolean) => setThreadFlag(c, threadId, "pinned", pinned);


/* ---------------- permanent delete (officers only) ---------------- */

/** The word an officer must type to confirm a permanent delete. */
export const DELETE_CONFIRM_WORD = "DELETE";

/**
 * Permanently delete a thread with everything hanging off it: posts, revisions, reactions, mentions, reads,
 * subscriptions, notifications (and their queued emails) and attachments, rows and stored files.
 * Two acknowledgements are required: `acknowledged` (the "cannot be undone" checkbox) and `confirmWord`, which
 * must be DELETE_CONFIRM_WORD. Only metadata is kept, in the audit log; the content is gone.
 */
export async function deleteThread(
  c: Caller,
  threadId: string,
  confirm: { acknowledged: boolean; confirmWord: string },
): Promise<{ channelSlug: string }> {
  requireOfficerCaller(c);
  if (!confirm.acknowledged) throw new DiscussionError("Tick the box to confirm this cannot be undone.");
  if (confirm.confirmWord.trim() !== DELETE_CONFIRM_WORD) {
    throw new DiscussionError(`Type ${DELETE_CONFIRM_WORD} to confirm.`);
  }
  const db = getDb();
  const { thread, channel } = await loadThread(db, c, threadId);

  const paths = await db.transaction(async (tx) => {
    // lets the post_revisions append-only trigger accept these DELETEs (drizzle/0003_thread_purge.sql)
    await tx.execute(sql`select set_config('app.purge_thread', 'on', true)`);
    const postIds = (await tx.select({ id: posts.id }).from(posts).where(eq(posts.threadId, thread.id))).map((p) => p.id);
    const anyPost = postIds.length ? postIds : [thread.id]; // inArray() needs a non-empty list; matches nothing

    const files = await tx
      .delete(attachments)
      .where(or(eq(attachments.threadId, thread.id), inArray(attachments.postId, anyPost)))
      .returning({ path: attachments.storagePath });
    // email_queue rows cascade with their notification
    await tx.delete(notifications).where(or(eq(notifications.threadId, thread.id), inArray(notifications.postId, anyPost)));
    if (postIds.length) {
      await tx.delete(mentions).where(inArray(mentions.postId, postIds));
      await tx.delete(reactions).where(inArray(reactions.postId, postIds));
      await tx.delete(postRevisions).where(inArray(postRevisions.postId, postIds));
    }
    await tx.delete(posts).where(eq(posts.threadId, thread.id));
    await tx.delete(threadRevisions).where(eq(threadRevisions.threadId, thread.id));
    await tx.delete(threadReads).where(eq(threadReads.threadId, thread.id));
    await tx.delete(threadSubscriptions).where(eq(threadSubscriptions.threadId, thread.id));
    await tx.delete(memberReads).where(and(eq(memberReads.targetType, "thread"), eq(memberReads.targetId, thread.id)));
    await tx.delete(threads).where(eq(threads.id, thread.id));
    await audit(tx, {
      actorId: c.memberId,
      action: "discussion.thread.delete",
      tableName: "threads",
      rowId: thread.id,
      // metadata only: keeping the title or bodies here would defeat a permanent delete
      oldValue: {
        channel: channel.slug,
        authorId: thread.authorId,
        createdAt: thread.createdAt,
        posts: postIds.length,
        attachments: files.length,
        hidden: thread.hidden,
      },
      newValue: null,
    });
    return files.map((f) => f.path);
  });

  // After commit: a failed object delete leaves an orphan in the bucket, never a dangling row.
  const results = await Promise.allSettled(paths.map((p) => deleteObject(p)));
  const failed = results.filter((r) => r.status === "rejected").length;
  if (failed) console.error(`deleteThread ${thread.id}: ${failed} of ${paths.length} stored files could not be deleted`);
  return { channelSlug: channel.slug };
}
