import { and, eq, isNull } from "drizzle-orm";
import { getDb } from "@/db";
import { memberReads, notifications } from "@/db/schema";

export type ReadTarget = "thread" | "photo" | "event";

const column = { thread: notifications.threadId, photo: notifications.photoId, event: notifications.eventId } as const;

/**
 * The member opened a thread, photo or event: record it and mark their notifications about it read in the same
 * transaction. A read notification is never emailed by the fallback or listed in the morning summary.
 * Returns how many notifications changed.
 */
export async function markViewed(c: { memberId: string }, type: ReadTarget, targetId: string): Promise<number> {
  const now = new Date();
  return getDb().transaction(async (tx) => {
    await tx
      .insert(memberReads)
      .values({ memberId: c.memberId, targetType: type, targetId, readAt: now })
      .onConflictDoUpdate({ target: [memberReads.memberId, memberReads.targetType, memberReads.targetId], set: { readAt: now } });
    const done = await tx
      .update(notifications)
      .set({ readAt: now })
      .where(and(eq(notifications.memberId, c.memberId), eq(column[type], targetId), isNull(notifications.readAt)))
      .returning({ id: notifications.id });
    return done.length;
  });
}
