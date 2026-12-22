import { and, asc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { getDb } from "@/db";
import { channels, events, memberEmails, members, notificationPrefs, notifications, photoComments, photos, posts, threadSubscriptions, threads } from "@/db/schema";
import { appTz } from "@/lib/calendar";
import { stripMentions } from "@/lib/mentions";
import { modeAllows, parseMode, type NotificationMode } from "@/lib/notification-modes";
import { getBranding } from "./branding";
import { nameSql } from "./discussion/read";
import { canSeePost, canSeeThread } from "./discussion/visibility";
import { getFeatureFlags } from "./features";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
export const baseUrl = () => (process.env.BETTER_AUTH_URL || "http://localhost:3100").replace(/\/$/, "");
const excerptOf = (s: string) => stripMentions(s).replace(/\s+/g, " ").trim().slice(0, 300);

/** Everything needed to decide whether a notification may still go out, and to word it. Loaded at send time. */
export type NotificationDetail = {
  id: string;
  kind: string;
  memberId: string;
  createdAt: Date;
  readAt: Date | null;
  pushedAt: Date | null;
  recipient: { active: boolean; isOfficer: boolean; emailMode: NotificationMode; pushMode: NotificationMode };
  actorId: string | null;
  actorName: string;
  thread: { id: string; title: string; type: string; hidden: boolean; visibility: string; authorId: string; channelVisibility: string; channelArchived: boolean } | null;
  post: { id: string; body: string; hidden: boolean; authorId: string } | null;
  photo: { id: string; title: string; active: boolean; uploaderId: string } | null;
  comment: { body: string; hidden: boolean } | null;
  event: { id: string; title: string; startsAt: Date; allDay: boolean; visibility: string } | null;
  /** reason the member follows the thread (for `reply`), if subscribed */
  subscriptionReason: string | null;
};

/** Notifications by id, with their current target data. Missing ids are absent from the map. */
export async function loadNotificationDetails(ids: string[]): Promise<Map<string, NotificationDetail>> {
  const out = new Map<string, NotificationDetail>();
  if (!ids.length) return out;
  const recipient = alias(members, "recipient");
  const db = getDb();
  for (let n = 0; n < ids.length; n += 500) {
    const rows = await db
      .select({
        n: notifications,
        rStatus: recipient.status,
        rRole: recipient.role,
        emailMode: notificationPrefs.mode,
        pushMode: notificationPrefs.pushMode,
        actorName: nameSql,
        thread: { id: threads.id, title: threads.title, type: threads.type, hidden: threads.hidden, visibility: threads.visibility, authorId: threads.authorId },
        channelVisibility: channels.visibility,
        channelArchived: channels.archived,
        post: { id: posts.id, body: posts.body, hidden: posts.hidden, authorId: posts.authorId },
        photo: { id: photos.id, title: photos.title, status: photos.status, uploaderId: photos.uploaderId },
        comment: { body: photoComments.body, hidden: photoComments.hidden },
        event: { id: events.id, title: events.title, startsAt: events.startsAt, allDay: events.allDay, visibility: events.visibility },
        subState: threadSubscriptions.state,
        subReason: threadSubscriptions.reason,
      })
      .from(notifications)
      .innerJoin(recipient, eq(recipient.id, notifications.memberId))
      .leftJoin(notificationPrefs, eq(notificationPrefs.memberId, notifications.memberId))
      .leftJoin(members, eq(members.id, notifications.actorId))
      .leftJoin(threads, eq(threads.id, notifications.threadId))
      .leftJoin(channels, eq(channels.id, threads.channelId))
      .leftJoin(posts, eq(posts.id, notifications.postId))
      .leftJoin(photos, eq(photos.id, notifications.photoId))
      .leftJoin(photoComments, eq(photoComments.id, notifications.photoCommentId))
      .leftJoin(events, eq(events.id, notifications.eventId))
      .leftJoin(
        threadSubscriptions,
        and(eq(threadSubscriptions.threadId, notifications.threadId), eq(threadSubscriptions.memberId, notifications.memberId)),
      )
      .where(inArray(notifications.id, ids.slice(n, n + 500)));
    for (const r of rows) {
      out.set(r.n.id, {
        id: r.n.id,
        kind: r.n.kind,
        memberId: r.n.memberId,
        createdAt: r.n.createdAt,
        readAt: r.n.readAt,
        pushedAt: r.n.pushedAt,
        recipient: { active: r.rStatus === "active", isOfficer: r.rRole === "officer", emailMode: parseMode(r.emailMode), pushMode: parseMode(r.pushMode) },
        actorId: r.n.actorId,
        actorName: r.actorName ?? "Someone",
        thread: r.thread?.id ? { ...r.thread, channelVisibility: r.channelVisibility ?? "officers", channelArchived: r.channelArchived ?? false } : null,
        post: r.post?.id ? r.post : null,
        photo: r.photo?.id ? { id: r.photo.id, title: r.photo.title, active: r.photo.status === "active", uploaderId: r.photo.uploaderId } : null,
        comment: r.comment?.body != null ? r.comment : null,
        event: r.event?.id ? r.event : null,
        subscriptionReason: r.subState === "subscribed" ? r.subReason : null,
      });
    }
  }
  return out;
}

/**
 * Why a notification must not go out (any channel) anymore, or null. Checked when pushing and again when the email
 * is rendered, so an edit, a hidden thread, a removed photo or a change of role in between is respected.
 */
export async function blockedReason(d: NotificationDetail): Promise<string | null> {
  if (!d.recipient.active) return "recipient inactive";
  if (d.readAt) return "already read";
  const flags = await getFeatureFlags();
  const who = { memberId: d.memberId, isOfficer: d.recipient.isOfficer };
  switch (d.kind) {
    case "mention":
    case "mention_all":
    case "reply":
    case "watched_reply":
    case "announcement":
    case "new_thread":
      if (!d.thread || !d.post) return "post gone";
      if (d.thread.hidden) return "thread hidden";
      if (!canSeeThread(who, { visibility: d.thread.channelVisibility, archived: d.thread.channelArchived }, d.thread)) return "not visible";
      if (!canSeePost(who, d.post)) return "post hidden";
      return null;
    case "photo_comment":
      if (!flags.gallery) return "gallery off";
      if (!d.photo?.active) return "photo removed";
      if (!d.comment || d.comment.hidden) return "comment hidden";
      return null;
    case "photo_upload":
      if (!flags.gallery) return "gallery off";
      if (!d.photo?.active) return "photo removed";
      return null;
    case "event":
    case "event_cancelled":
      if (!flags.calendar) return "calendar off";
      if (!d.event) return "event gone";
      if (d.event.visibility !== "all" && !d.recipient.isOfficer) return "not visible";
      return null;
    default:
      return "unknown kind";
  }
}

/** Notifications for the same thing collapse: one push and one email per member per thread, photo, event or upload batch. */
export function groupKey(d: Pick<NotificationDetail, "kind" | "thread" | "photo" | "event" | "actorId" | "id">): string {
  if (d.thread) return `thread:${d.thread.id}`;
  if (d.kind === "photo_upload") return `upload:${d.actorId}`;
  if (d.photo) return `photo:${d.photo.id}`;
  if (d.event) return `event:${d.event.id}`;
  return `n:${d.id}`;
}

const eventWhen = (e: { startsAt: Date; allDay: boolean }) =>
  new Intl.DateTimeFormat(
    "en-US",
    e.allDay
      ? { weekday: "short", month: "short", day: "numeric", timeZone: appTz() }
      : { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short", timeZone: appTz() },
  ).format(e.startsAt) + (e.allDay ? " (all day)" : "");

const REASON_TEXT: Record<string, string> = {
  author: "you started it",
  replied: "you replied",
  mentioned: "you were mentioned",
  manual: "you subscribed",
};

/** Number of photos an upload notification covers (same uploader, same 10-minute batch). */
async function uploadCount(d: NotificationDetail): Promise<number> {
  if (!d.actorId) return 1;
  const from = new Date(d.createdAt.getTime() - 10 * 60_000);
  const to = new Date(d.createdAt.getTime() + 10 * 60_000);
  const [r] = await getDb()
    .select({ n: sql<number>`count(*)::int` })
    .from(photos)
    .where(and(eq(photos.uploaderId, d.actorId), eq(photos.status, "active"), gte(photos.updatedAt, from), lte(photos.updatedAt, to)));
  return Math.max(1, r?.n ?? 1);
}

export type RenderedNotification = {
  /** short label for push titles and email subjects, e.g. `Reply: Homecoming` */
  subject: string;
  /** one sentence: who did what */
  what: string;
  /** quoted text, if any */
  excerpt: string;
  url: string;
  linkLabel: string;
  /** why the member got it (email footer) */
  because: string;
  /** link to stop this thread's emails, if it is a thread */
  unsubscribeUrl: string | null;
};

/**
 * Word one notification, or a group of them about the same thing (newest last). A group of replies reads
 * "3 new replies in …" with the newest excerpt.
 */
export async function renderNotification(group: NotificationDetail[], base = baseUrl()): Promise<RenderedNotification> {
  const d = group[group.length - 1];
  const actor = d.actorName;
  const t = d.thread;
  const threadUrl = t ? `${base}/t/${t.id}${d.post ? `#post-${d.post.id}` : ""}` : "";
  const unsubscribeUrl = t ? `${base}/t/${t.id}?unsubscribe=1` : null;
  const replies = group.filter((g) => g.kind === "reply" || g.kind === "watched_reply").length;
  switch (d.kind) {
    case "mention":
    case "mention_all":
    case "reply":
    case "watched_reply":
    case "announcement":
    case "new_thread": {
      const title = t!.title;
      const strongest = group.find((g) => g.kind === "mention") ?? group.find((g) => g.kind === "mention_all") ?? d;
      let what: string;
      let label: string;
      if (strongest.kind === "mention") [what, label] = [`${strongest.actorName} mentioned you in "${title}"`, "Mention"];
      else if (strongest.kind === "mention_all") [what, label] = [`${strongest.actorName} mentioned everyone in "${title}"`, "Mention"];
      else if (d.kind === "announcement") [what, label] = [`New announcement from ${actor}: "${title}"`, "Announcement"];
      else if (d.kind === "new_thread") [what, label] = [`${actor} started a new thread: "${title}"`, "New thread"];
      else if (replies > 1) [what, label] = [`${replies} new replies in "${title}"`, "Replies"];
      else [what, label] = [`${actor} replied in "${title}"`, "Reply"];
      const because =
        d.kind === "reply" && d.subscriptionReason
          ? `You're getting this because you're subscribed to this thread (${REASON_TEXT[d.subscriptionReason] ?? "subscribed"}).`
          : d.kind === "watched_reply" || d.kind === "new_thread"
            ? `You're getting this because your notifications are set to All.`
            : strongest.kind === "mention" || strongest.kind === "mention_all"
              ? "You're getting this because you were mentioned."
              : "You're getting this because of your notification settings.";
      return { subject: `${label}: ${title}`, what, excerpt: excerptOf(d.post!.body), url: threadUrl, linkLabel: "View the discussion", because, unsubscribeUrl };
    }
    case "photo_comment": {
      const p = d.photo!;
      const titled = p.title.trim();
      const what =
        p.uploaderId === d.memberId
          ? `${actor} commented on your photo${titled ? ` "${titled}"` : ""}`
          : `${actor} also commented on a photo you commented on${titled ? ` ("${titled}")` : ""}`;
      return {
        subject: `New comment on ${titled ? `"${titled}"` : "a gallery photo"}`,
        what,
        excerpt: d.comment!.body.replace(/\s+/g, " ").slice(0, 300),
        url: `${base}/gallery?photo=${p.id}`,
        linkLabel: "View the photo",
        because: "You're getting this because it's your photo or you commented on it.",
        unsubscribeUrl: null,
      };
    }
    case "photo_upload": {
      const n = await uploadCount(d);
      return {
        subject: `New photos from ${actor}`,
        what: `${actor} added ${n === 1 ? "a photo" : `${n} photos`} to the gallery`,
        excerpt: "",
        url: `${base}/gallery?photo=${d.photo!.id}`,
        linkLabel: "View the gallery",
        because: "You're getting this because your notifications are set to All.",
        unsubscribeUrl: null,
      };
    }
    case "event":
    case "event_cancelled": {
      const e = d.event!;
      const cancelled = d.kind === "event_cancelled";
      return {
        subject: `${cancelled ? "Cancelled" : "New event"}: ${e.title}`,
        what: cancelled ? `${actor} cancelled the event "${e.title}" (${eventWhen(e)})` : `${actor} added an event: "${e.title}", ${eventWhen(e)}`,
        excerpt: "",
        url: `${base}/calendar/${e.id}`,
        linkLabel: "View the event",
        because: "You're getting this because your notifications are set to All.",
        unsubscribeUrl: null,
      };
    }
    default:
      return { subject: "Notification", what: "You have a new notification", excerpt: "", url: `${base}/notifications`, linkLabel: "Open", because: "", unsubscribeUrl: null };
  }
}

export type Mail = { to: string; subject: string; html: string; text: string };

/** The email for one rendered notification (or group). */
export async function notificationEmail(to: string, r: RenderedNotification): Promise<Mail> {
  const { siteName } = await getBranding();
  const base = baseUrl();
  const footerText = [r.because, r.unsubscribeUrl ? `Unsubscribe from this thread: ${r.unsubscribeUrl}` : "", `Change email notifications in your profile: ${base}/profile`, siteName]
    .filter(Boolean)
    .join("\n");
  const text = `${r.what}\n\n${r.excerpt ? `${r.excerpt}\n\n` : ""}View it: ${r.url}\n\n${footerText}`;
  const html = `<p>${esc(r.what)}</p>${
    r.excerpt ? `<blockquote style="color:#444;border-left:3px solid #ccc;margin:0;padding-left:12px">${esc(r.excerpt)}</blockquote>` : ""
  }<p><a href="${esc(r.url)}">${esc(r.linkLabel)}</a></p><p style="color:#666;font-size:12px">${esc(r.because)}${
    r.unsubscribeUrl ? ` <a href="${esc(r.unsubscribeUrl)}">Unsubscribe from this thread</a>.` : ""
  } <a href="${esc(`${base}/profile`)}">Change email notifications</a>. Sent by ${esc(siteName)}.</p>`;
  return { to, subject: r.subject, html, text };
}

/** Whether a member's email mode lets this notification be emailed. */
export const emailAllowed = (d: NotificationDetail) => modeAllows(d.recipient.emailMode, d.kind);
/** Whether a member's push mode lets this notification be pushed. */
export const pushAllowed = (d: NotificationDetail) => modeAllows(d.recipient.pushMode, d.kind);

/** Preferred address per member: primary first, then the login address. */
export async function memberEmailMap(memberIds: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const ids = [...new Set(memberIds)];
  for (let n = 0; n < ids.length; n += 1000) {
    const rows = await getDb()
      .select({ memberId: memberEmails.memberId, email: memberEmails.email })
      .from(memberEmails)
      .where(inArray(memberEmails.memberId, ids.slice(n, n + 1000)))
      .orderBy(sql`${memberEmails.isPrimary} desc, (${memberEmails.kind} = 'login') desc`, asc(memberEmails.email));
    for (const r of rows) if (!out.has(r.memberId)) out.set(r.memberId, r.email);
  }
  return out;
}
