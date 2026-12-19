import { KIND_RANK, type NotificationKind } from "@/lib/notification-modes";
import { createNotifications, notificationAudience } from "@/server/notifications";
import { threadSubscribers } from "./subscriptions";

export type NotifyInput = {
  /** a hidden thread notifies nobody (its author can still post in it, but only officers can read it) */
  thread: { id: string; title: string; type: string; hidden?: boolean };
  postId: string;
  actorId: string;
  /** audience restricted to officers (private channel or thread) */
  officersOnly: boolean;
  /** "post": a new thread or reply. "edit": an edited post, which only notifies newly mentioned members. */
  event: "new_thread" | "reply" | "edit";
  mentionedIds: string[];
  /** an officer used @all: everyone who can see the thread gets `mention_all` */
  mentionAll?: boolean;
};

/**
 * Create in-app notifications for a post; delivery (push, then email) happens in the notify cron
 * (src/server/notify-dispatch.ts). One notification per person per post, the strongest reason wins:
 * mention > mention_all > announcement > new_thread > reply (subscribed) > watched_reply ("All" mode).
 * The actor is never notified. Best effort: never throws.
 */
export async function notifyForPost(i: NotifyInput): Promise<void> {
  if (i.thread.hidden) return;
  try {
    const want = new Map<string, NotificationKind>();
    const add = (ids: string[], k: NotificationKind) => {
      for (const id of ids) {
        if (id === i.actorId) continue;
        const cur = want.get(id);
        if (!cur || KIND_RANK[k] > KIND_RANK[cur]) want.set(id, k);
      }
    };
    const restricted = { officersOnly: i.officersOnly };

    add(await notificationAudience({ ...restricted, ids: i.mentionedIds }), "mention");
    if (i.mentionAll) add(await notificationAudience(restricted), "mention_all");

    if (i.event === "new_thread") {
      if (i.thread.type === "announcement") add(await notificationAudience(restricted), "announcement");
      else add(await notificationAudience({ ...restricted, allModeOnly: true }), "new_thread");
    } else if (i.event === "reply") {
      const subs = await threadSubscribers(i.thread.id);
      add(await notificationAudience({ ...restricted, ids: subs.subscribed }), "reply");
      // "All" members follow every thread they can see, unless they unsubscribed from this one
      add(await notificationAudience({ ...restricted, allModeOnly: true, exclude: [...subs.subscribed, ...subs.unsubscribed] }), "watched_reply");
    }

    await createNotifications(
      [...want].map(([memberId, kind]) => ({ memberId, kind, threadId: i.thread.id, postId: i.postId, actorId: i.actorId })),
    );
  } catch (e) {
    console.error("notification failed", e);
  }
}
