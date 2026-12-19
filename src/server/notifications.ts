import { and, eq, inArray, or, type SQL } from "drizzle-orm";
import { getDb } from "@/db";
import { members, notificationPrefs, notifications } from "@/db/schema";
import type { NotificationKind } from "@/lib/notification-modes";
import { scheduleNotificationDelivery } from "./notify-dispatch";

export type NewNotification = {
  memberId: string;
  kind: NotificationKind;
  actorId?: string | null;
  threadId?: string | null;
  postId?: string | null;
  photoId?: string | null;
  photoCommentId?: string | null;
  eventId?: string | null;
};

/**
 * Active members who may receive a notification: optionally only officers (restricted audience), only some ids,
 * and only those whose email or push mode is "all" (for "All"-only kinds).
 */
export async function notificationAudience(opts: { officersOnly: boolean; allModeOnly?: boolean; ids?: string[]; exclude?: string[] }): Promise<string[]> {
  const db = getDb();
  const run = async (ids?: string[]) => {
    const conds: (SQL | undefined)[] = [
      eq(members.status, "active"),
      opts.officersOnly ? eq(members.role, "officer") : undefined,
      ids ? inArray(members.id, ids) : undefined,
      opts.allModeOnly ? or(eq(notificationPrefs.mode, "all"), eq(notificationPrefs.pushMode, "all")) : undefined,
    ];
    const q = db.select({ id: members.id }).from(members);
    const rows = opts.allModeOnly
      ? await q.innerJoin(notificationPrefs, eq(notificationPrefs.memberId, members.id)).where(and(...conds))
      : await q.where(and(...conds));
    return rows.map((r) => r.id);
  };
  let out: string[];
  if (opts.ids) {
    const ids = [...new Set(opts.ids)];
    out = [];
    for (let n = 0; n < ids.length; n += 1000) out.push(...(await run(ids.slice(n, n + 1000))));
  } else {
    out = await run();
  }
  const skip = new Set(opts.exclude ?? []);
  return out.filter((id) => !skip.has(id));
}

/** Record in-app notifications, then hand them to delivery (push/email). Never throws. */
export async function createNotifications(rows: NewNotification[]): Promise<void> {
  if (!rows.length) return;
  try {
    const db = getDb();
    for (let n = 0; n < rows.length; n += 500) await db.insert(notifications).values(rows.slice(n, n + 500));
    await scheduleNotificationDelivery();
  } catch (e) {
    console.error("creating notifications failed", e);
  }
}
