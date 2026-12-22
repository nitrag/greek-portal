import { and, eq, or, sql, type SQL } from "drizzle-orm";
import { channels, threads, posts } from "@/db/schema";

/** Who is asking. Every discussion data-access function takes one. */
export type Caller = { memberId: string; isOfficer: boolean };

export const REACTION_EMOJI = ["👍", "❤️", "😂", "🎉", "👀", "🙏"] as const;

export class DiscussionError extends Error {}

type ChannelLike = { visibility: string; archived?: boolean };
type ThreadLike = { visibility: string; hidden: boolean; authorId: string };
type PostLike = { hidden: boolean; authorId: string };

/**
 * Pure predicate mirroring `threadVisibleSql`. Hidden threads show to officers and their authors; threads in an
 * archived channel only to officers.
 */
export function canSeeThread(c: Caller, channel: ChannelLike, thread: ThreadLike): boolean {
  if (c.isOfficer) return true;
  if (channel.archived) return false;
  if (channel.visibility !== "all" || thread.visibility !== "inherit") return false;
  return !thread.hidden || thread.authorId === c.memberId;
}

export function canSeePost(c: Caller, post: PostLike): boolean {
  return !post.hidden || c.isOfficer;
}

/** The single SQL visibility filter. Query must join `channels` and `threads`. */
export function threadVisibleSql(c: Caller): SQL {
  if (c.isOfficer) return sql`true`;
  return and(
    eq(channels.archived, false),
    eq(channels.visibility, "all"),
    eq(threads.visibility, "inherit"),
    or(eq(threads.hidden, false), eq(threads.authorId, c.memberId)),
  )!;
}

export function postVisibleSql(c: Caller): SQL {
  if (c.isOfficer) return sql`true`;
  return eq(posts.hidden, false);
}

/** Whether the audience of a thread is restricted to officers. */
export function officersOnly(channel: ChannelLike, thread: { visibility: string }) {
  return channel.visibility !== "all" || thread.visibility !== "inherit";
}
