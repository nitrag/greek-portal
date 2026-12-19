import { and, eq, sql } from "drizzle-orm";
import { getDb, type Db, type Tx } from "@/db";
import { channels, notificationPrefs, threadSubscriptions, threads } from "@/db/schema";
import { audit } from "@/server/audit";
import { isUuid } from "./read";
import { DiscussionError, threadVisibleSql, type Caller } from "./visibility";

export type SubscriptionReason = "author" | "replied" | "mentioned" | "manual";

/**
 * Subscribe members to a thread inside a write transaction. An existing row (including an explicit unsubscribe)
 * is left alone, except with `resubscribe` (replying re-subscribes, as on GitHub).
 */
export async function autoSubscribe(tx: Db | Tx, threadId: string, memberIds: string[], reason: SubscriptionReason, opts: { resubscribe?: boolean } = {}) {
  const ids = [...new Set(memberIds)];
  if (!ids.length) return;
  const q = tx.insert(threadSubscriptions).values(ids.map((memberId) => ({ memberId, threadId, reason })));
  if (opts.resubscribe) {
    // keep the original reason when already subscribed; an unsubscribed row comes back with this reason
    await q.onConflictDoUpdate({
      target: [threadSubscriptions.memberId, threadSubscriptions.threadId],
      set: {
        reason: sql`case when ${threadSubscriptions.state} = 'unsubscribed' then excluded.reason else ${threadSubscriptions.reason} end`,
        state: "subscribed",
        updatedAt: new Date(),
      },
    });
  } else {
    await q.onConflictDoNothing();
  }
}

export type ThreadSubscriptionView = {
  subscribed: boolean;
  /** why: a stored reason, or "all" when they follow every thread through an "All" notification mode */
  reason: SubscriptionReason | "all" | null;
};

/** The caller's subscription to a thread they can see. */
export async function getThreadSubscription(c: Caller, threadId: string): Promise<ThreadSubscriptionView> {
  const db = getDb();
  const [row] = await db
    .select({ state: threadSubscriptions.state, reason: threadSubscriptions.reason })
    .from(threadSubscriptions)
    .where(and(eq(threadSubscriptions.memberId, c.memberId), eq(threadSubscriptions.threadId, threadId)));
  if (row) return { subscribed: row.state === "subscribed", reason: row.state === "subscribed" ? (row.reason as SubscriptionReason) : null };
  const [p] = await db
    .select({ mode: notificationPrefs.mode, pushMode: notificationPrefs.pushMode })
    .from(notificationPrefs)
    .where(eq(notificationPrefs.memberId, c.memberId));
  const all = p?.mode === "all" || p?.pushMode === "all";
  return { subscribed: all, reason: all ? "all" : null };
}

/** Subscribe or unsubscribe the caller by hand (thread page button, email footer link). */
export async function setThreadSubscription(c: Caller, threadId: string, subscribed: boolean): Promise<void> {
  if (!isUuid(threadId)) throw new DiscussionError("Thread not found.");
  const db = getDb();
  const [t] = await db
    .select({ id: threads.id })
    .from(threads)
    .innerJoin(channels, eq(channels.id, threads.channelId))
    .where(and(eq(threads.id, threadId), threadVisibleSql(c)))
    .limit(1);
  if (!t) throw new DiscussionError("Thread not found.");
  const state = subscribed ? "subscribed" : "unsubscribed";
  await db.transaction(async (tx) => {
    await tx
      .insert(threadSubscriptions)
      .values({ memberId: c.memberId, threadId, state, reason: "manual" })
      .onConflictDoUpdate({
        target: [threadSubscriptions.memberId, threadSubscriptions.threadId],
        // subscribing by hand keeps an existing reason only if they were already subscribed
        set: subscribed
          ? { state, updatedAt: new Date(), reason: sql`case when ${threadSubscriptions.state} = 'subscribed' then ${threadSubscriptions.reason} else 'manual' end` }
          : { state, updatedAt: new Date() },
      });
    await audit(tx, { actorId: c.memberId, action: subscribed ? "discussion.thread.subscribe" : "discussion.thread.unsubscribe", tableName: "thread_subscriptions", rowId: threadId });
  });
}

/** Members subscribed to a thread (state = subscribed), and members who explicitly unsubscribed. */
export async function threadSubscribers(threadId: string): Promise<{ subscribed: string[]; unsubscribed: string[] }> {
  const rows = await getDb()
    .select({ memberId: threadSubscriptions.memberId, state: threadSubscriptions.state })
    .from(threadSubscriptions)
    .where(eq(threadSubscriptions.threadId, threadId));
  return {
    subscribed: rows.filter((r) => r.state === "subscribed").map((r) => r.memberId),
    unsubscribed: rows.filter((r) => r.state === "unsubscribed").map((r) => r.memberId),
  };
}
