import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import { isFeatureEnabled } from "@/server/features";
import { getDb } from "@/db";
import type { AttachmentView } from "@/lib/attachments";
import {
  members,
  channels,
  events,
  notifications,
  photos,
  posts,
  reactions,
  threadReads,
  threads,
} from "@/db/schema";
import { MENTION_ALL_ID } from "@/lib/mentions";
import { attachmentsByPost } from "./attachments";
import { threadVisibleSql, type Caller } from "./visibility";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (s: string) => UUID_RE.test(s);

/** "Preferred-or-first Last" */
export const nameSql = sql<string>`coalesce(nullif(${members.preferredName}, ''), ${members.firstName}) || ' ' || ${members.lastName}`;

const likeEscape = (s: string) => s.replace(/[\\%_]/g, (m) => "\\" + m);

/* ---------------- channels ---------------- */

export async function listChannels(c: Caller) {
  return getDb()
    .select()
    .from(channels)
    .where(and(eq(channels.archived, false), c.isOfficer ? undefined : eq(channels.visibility, "all")))
    .orderBy(asc(channels.sortOrder), asc(channels.name));
}

/** An open channel by slug. Officers also get archived ones (read-only), members never do. */
export async function getChannel(c: Caller, slug: string) {
  const [row] = await getDb()
    .select()
    .from(channels)
    .where(
      and(
        eq(channels.slug, slug),
        c.isOfficer ? undefined : eq(channels.archived, false),
        c.isOfficer ? undefined : eq(channels.visibility, "all"),
      ),
    )
    .limit(1);
  return row ?? null;
}

/** channelId -> number of visible threads with activity the caller hasn't read. */
export async function unreadCounts(c: Caller): Promise<Record<string, number>> {
  const rows = await getDb()
    .select({ channelId: threads.channelId, n: sql<number>`count(*)::int` })
    .from(threads)
    .innerJoin(channels, eq(channels.id, threads.channelId))
    .leftJoin(threadReads, and(eq(threadReads.threadId, threads.id), eq(threadReads.memberId, c.memberId)))
    .where(
      and(
        threadVisibleSql(c),
        eq(channels.archived, false),
        or(isNull(threadReads.lastReadAt), gt(threads.lastActivityAt, threadReads.lastReadAt)),
      ),
    )
    .groupBy(threads.channelId);
  return Object.fromEntries(rows.map((r) => [r.channelId, r.n]));
}

/* ---------------- thread lists ---------------- */

export const THREADS_PER_PAGE = 25;

function threadListSelect(c: Caller) {
  return getDb()
    .select({
      id: threads.id,
      title: threads.title,
      type: threads.type,
      pinned: threads.pinned,
      locked: threads.locked,
      hidden: threads.hidden,
      isOfficial: threads.isOfficial,
      visibility: threads.visibility,
      createdAt: threads.createdAt,
      lastActivityAt: threads.lastActivityAt,
      replyCount: threads.replyCount,
      authorId: threads.authorId,
      authorName: nameSql,
      channelSlug: channels.slug,
      channelName: channels.name,
      unread: sql<boolean>`(${threadReads.lastReadAt} is null or ${threads.lastActivityAt} > ${threadReads.lastReadAt})`,
    })
    .from(threads)
    .innerJoin(channels, eq(channels.id, threads.channelId))
    .innerJoin(members, eq(members.id, threads.authorId))
    .leftJoin(threadReads, and(eq(threadReads.threadId, threads.id), eq(threadReads.memberId, c.memberId)));
}
export type ThreadListItem = Awaited<ReturnType<typeof recentActivity>>[number];

export async function listThreads(c: Caller, channelSlug: string, page = 1) {
  const channel = await getChannel(c, channelSlug);
  if (!channel) return null;
  const where = and(eq(threads.channelId, channel.id), threadVisibleSql(c));
  const offset = (Math.max(1, page) - 1) * THREADS_PER_PAGE;
  const [rows, [{ total }]] = await Promise.all([
    threadListSelect(c)
      .where(where)
      .orderBy(desc(threads.pinned), desc(threads.lastActivityAt))
      .limit(THREADS_PER_PAGE)
      .offset(offset),
    getDb()
      .select({ total: sql<number>`count(*)::int` })
      .from(threads)
      .innerJoin(channels, eq(channels.id, threads.channelId))
      .where(where),
  ]);
  return { channel, threads: rows, total, page: Math.max(1, page), pages: Math.max(1, Math.ceil(total / THREADS_PER_PAGE)) };
}

/** Recent activity across all visible channels, pinned first. */
export async function recentActivity(c: Caller, limit = 30) {
  return threadListSelect(c)
    .where(and(threadVisibleSql(c), eq(channels.archived, false)))
    .orderBy(desc(threads.pinned), desc(threads.lastActivityAt))
    .limit(limit);
}

/* ---------------- single thread ---------------- */

export async function getThread(c: Caller, threadId: string) {
  if (!isUuid(threadId)) return null;
  const db = getDb();
  const [head] = await db
    .select({ thread: threads, channel: channels, authorName: nameSql })
    .from(threads)
    .innerJoin(channels, eq(channels.id, threads.channelId))
    .innerJoin(members, eq(members.id, threads.authorId))
    .where(and(eq(threads.id, threadId), threadVisibleSql(c)))
    .limit(1);
  if (!head) return null;

  const postRows = await db
    .select({ post: posts, authorName: nameSql, authorTitle: members.title, authorRole: members.role, authorPhotoAt: members.photoUpdatedAt, authorPhotoKey: members.photoKey })
    .from(posts)
    .innerJoin(members, eq(members.id, posts.authorId))
    .where(eq(posts.threadId, threadId))
    .orderBy(asc(posts.createdAt));
  // Hidden posts stay in the list for non-officers as placeholders; their content is never loaded into the view.
  const removed = (p: (typeof postRows)[number]) => p.post.hidden && !c.isOfficer;
  const postIds = postRows.filter((p) => !removed(p)).map((p) => p.post.id);

  const [reactionRows, [read], filesByPost] = await Promise.all([
    postIds.length
      ? db
          .select({
            postId: reactions.postId,
            emoji: reactions.emoji,
            n: sql<number>`count(*)::int`,
            mine: sql<boolean>`bool_or(${reactions.memberId} = ${c.memberId})`,
          })
          .from(reactions)
          .where(inArray(reactions.postId, postIds))
          .groupBy(reactions.postId, reactions.emoji)
      : [],
    db
      .select({ at: threadReads.lastReadAt })
      .from(threadReads)
      .where(and(eq(threadReads.threadId, threadId), eq(threadReads.memberId, c.memberId))),
    // Only for posts the caller may see: hidden-post placeholders never carry attachments.
    attachmentsByPost(db, postIds),
  ]);

  const byPost = <T extends { postId: string }>(rows: T[]) => {
    const m = new Map<string, T[]>();
    for (const r of rows) m.set(r.postId, [...(m.get(r.postId) ?? []), r]);
    return m;
  };
  const reactionsByPost = byPost(reactionRows);

  return {
    ...head,
    lastReadAt: read?.at ?? null,
    posts: postRows.map((p) =>
      removed(p)
        ? {
            id: p.post.id,
            threadId: p.post.threadId,
            parentPostId: p.post.parentPostId,
            isOpening: p.post.isOpening,
            createdAt: p.post.createdAt,
            hidden: true,
            removed: true as const,
            authorId: "",
            authorName: "",
            authorPhotoVersion: null as number | null,
            authorTitle: null,
            authorIsOfficer: false,
            body: null,
            hiddenReason: null,
            editedAt: null,
            reactions: [],
            attachments: [] as AttachmentView[],
          }
        : {
            id: p.post.id,
            threadId: p.post.threadId,
            parentPostId: p.post.parentPostId,
            isOpening: p.post.isOpening,
            createdAt: p.post.createdAt,
            hidden: p.post.hidden,
            removed: false as const,
            authorId: p.post.authorId,
            authorName: p.authorName,
            authorPhotoVersion: p.authorPhotoKey && p.authorPhotoAt ? p.authorPhotoAt.getTime() : null,
            authorTitle: p.authorTitle,
            authorIsOfficer: p.authorRole === "officer",
            body: p.post.body as string | null,
            hiddenReason: p.post.hiddenReason,
            editedAt: p.post.editedAt,
            reactions: (reactionsByPost.get(p.post.id) ?? []).map((r) => ({ emoji: r.emoji, n: r.n, mine: r.mine })),
            attachments: filesByPost.get(p.post.id) ?? [],
          },
    ),
  };
}
export type ThreadView = NonNullable<Awaited<ReturnType<typeof getThread>>>;

/* ---------------- mention suggestions ---------------- */

export async function mentionSuggestions(c: Caller, prefix: string, limit = 8) {
  const q = prefix.trim();
  if (!q) return [];
  // officers can notify everyone who can see the thread with @all
  const everyone = c.isOfficer && "all".startsWith(q.toLowerCase()) ? [{ id: MENTION_ALL_ID, name: "all" }] : [];
  const pat = `${likeEscape(q)}%`;
  const rows = await getDb()
    .select({ id: members.id, name: nameSql })
    .from(members)
    .where(
      and(
        eq(members.status, "active"),
        or(
          sql`${members.firstName} ilike ${pat}`,
          sql`${members.lastName} ilike ${pat}`,
          sql`${members.preferredName} ilike ${pat}`,
          sql`(${nameSql}) ilike ${pat}`,
          sql`(${members.firstName} || ' ' || ${members.lastName}) ilike ${pat}`,
        ),
      ),
    )
    .orderBy(asc(members.lastName), asc(members.firstName))
    .limit(limit);
  return [...everyone, ...rows];
}

/* ---------------- search ---------------- */

const MENTION_PG = "@\\[([^\\]]*)\\]\\((?:[0-9a-fA-F-]{36}|all)\\)";
export const SEARCH_MARK_START = "«";
export const SEARCH_MARK_END = "»";

export async function searchContent(c: Caller, q: string, limit = 30) {
  const term = q.trim().slice(0, 200);
  if (!term) return [];
  const tsq = sql`websearch_to_tsquery('english', ${term})`;
  const cleaned = sql`regexp_replace(p.body, ${MENTION_PG}, ${"@\\1"}, 'g')`;
  const postVisible = c.isOfficer
    ? sql`true`
    : sql`p.hidden = false`;
  const excerpt = sql<string | null>`(
    select ts_headline('english', ${cleaned}, ${tsq},
      ${`StartSel=${SEARCH_MARK_START},StopSel=${SEARCH_MARK_END},MaxFragments=2,MaxWords=28,MinWords=10,FragmentDelimiter= … `})
    from posts p
    where p.thread_id = ${threads.id} and p.search @@ ${tsq} and ${postVisible}
    order by ts_rank(p.search, ${tsq}) desc limit 1)`;
  const rank = sql<number>`greatest(
    ts_rank(${threads.search}, ${tsq}) * 2,
    coalesce((select max(ts_rank(p.search, ${tsq})) from posts p
      where p.thread_id = ${threads.id} and p.search @@ ${tsq} and ${postVisible}), 0))`;
  const hasPostMatch = sql`exists (select 1 from posts p where p.thread_id = ${threads.id} and p.search @@ ${tsq} and ${postVisible})`;
  return getDb()
    .select({
      id: threads.id,
      title: threads.title,
      type: threads.type,
      hidden: threads.hidden,
      createdAt: threads.createdAt,
      lastActivityAt: threads.lastActivityAt,
      replyCount: threads.replyCount,
      authorName: nameSql,
      channelSlug: channels.slug,
      channelName: channels.name,
      excerpt,
      rank,
    })
    .from(threads)
    .innerJoin(channels, eq(channels.id, threads.channelId))
    .innerJoin(members, eq(members.id, threads.authorId))
    .where(and(threadVisibleSql(c), eq(channels.archived, false), or(sql`${threads.search} @@ ${tsq}`, hasPostMatch)))
    .orderBy(desc(rank), desc(threads.lastActivityAt))
    .limit(limit);
}

/* ---------------- notifications ---------------- */

export async function listNotifications(c: Caller, limit = 50) {
  const photosOn = await isFeatureEnabled("gallery");
  const calendarOn = await isFeatureEnabled("calendar");
  return getDb()
    .select({
      id: notifications.id,
      kind: notifications.kind,
      createdAt: notifications.createdAt,
      readAt: notifications.readAt,
      threadId: notifications.threadId,
      postId: notifications.postId,
      photoId: notifications.photoId,
      eventId: notifications.eventId,
      threadTitle: threads.title,
      photoTitle: photos.title,
      eventTitle: events.title,
      actorName: nameSql,
    })
    .from(notifications)
    .leftJoin(threads, eq(threads.id, notifications.threadId))
    .leftJoin(channels, eq(channels.id, threads.channelId))
    .leftJoin(photos, and(eq(photos.id, notifications.photoId), eq(photos.status, "active")))
    .leftJoin(events, eq(events.id, notifications.eventId))
    .leftJoin(members, eq(members.id, notifications.actorId))
    .where(and(eq(notifications.memberId, c.memberId), visibleNotificationSql(c, photosOn, calendarOn)))
    .orderBy(desc(notifications.createdAt))
    .limit(limit);
}

/**
 * Thread notifications follow thread visibility; photo notifications need the photo to still be active; event
 * notifications follow event visibility. A disabled feature hides its notifications (rows are kept).
 */
function visibleNotificationSql(c: Caller, photosOn: boolean, calendarOn: boolean) {
  const parts = [and(isNotNull(notifications.threadId), threadVisibleSql(c))];
  if (photosOn) parts.push(and(isNotNull(notifications.photoId), eq(photos.status, "active")));
  if (calendarOn) parts.push(and(isNotNull(notifications.eventId), isNotNull(events.id), c.isOfficer ? undefined : eq(events.visibility, "all")));
  return or(...parts)!;
}

export async function unreadNotificationCount(c: Caller): Promise<number> {
  const photosOn = await isFeatureEnabled("gallery");
  const calendarOn = await isFeatureEnabled("calendar");
  const [r] = await getDb()
    .select({ n: sql<number>`count(*)::int` })
    .from(notifications)
    .leftJoin(threads, eq(threads.id, notifications.threadId))
    .leftJoin(channels, eq(channels.id, threads.channelId))
    .leftJoin(photos, and(eq(photos.id, notifications.photoId), eq(photos.status, "active")))
    .leftJoin(events, eq(events.id, notifications.eventId))
    .where(and(eq(notifications.memberId, c.memberId), isNull(notifications.readAt), visibleNotificationSql(c, photosOn, calendarOn)));
  return r?.n ?? 0;
}

export async function markAllNotificationsRead(c: Caller) {
  await getDb()
    .update(notifications)
    .set({ readAt: new Date() })
    .where(and(eq(notifications.memberId, c.memberId), isNull(notifications.readAt)));
}

