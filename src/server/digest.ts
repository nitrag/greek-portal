import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, lte, ne, or, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { members, memberEmails, channels, events, notificationPrefs, posts, threads } from "@/db/schema";
import { queueEmailIn, sendQueued } from "@/server/email";
import { nameSql } from "./discussion/read";
import { isFeatureEnabled } from "./features";
import { countNewPhotos } from "./photos/read";
import { listDigestEvents } from "./events";
import { appTz } from "@/lib/calendar";
import { DEFAULT_PRIMARY, DEFAULT_SITE_NAME } from "@/lib/branding";
import { getBranding } from "./branding";
import { audit } from "./audit";
import { signUnsubscribeToken } from "./unsubscribe-token";
import { postVisibleSql, threadVisibleSql, type Caller } from "./discussion/visibility";

const CAP = 15;
const MIN_GAP_MS = 6 * 24 * 3600_000;
const WEEK_MS = 7 * 24 * 3600_000;

export type DigestNewThread = { id: string; title: string; channel: string; author: string; replies: number };
export type DigestActiveThread = { id: string; title: string; channel: string; newReplies: number };
export type DigestEvent = { id: string; title: string; startsAt: Date; allDay: boolean };
export type Digest = {
  newThreads: DigestNewThread[];
  active: DigestActiveThread[];
  newPhotos?: number;
  /** events added since the last digest */
  newEvents?: DigestEvent[];
  upcomingEvents?: DigestEvent[];
};

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const baseUrl = () => (process.env.BETTER_AUTH_URL || "http://localhost:3100").replace(/\/$/, "");
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Visible-only activity since `since`. Hidden/officer-only content never appears for non-officers. */
export async function buildDigest(who: Caller, since: Date): Promise<Digest> {
  const db = getDb();
  const newRows = await db
    .select({ id: threads.id, title: threads.title, channel: channels.name, author: nameSql, replies: threads.replyCount })
    .from(threads)
    .innerJoin(channels, eq(channels.id, threads.channelId))
    .innerJoin(members, eq(members.id, threads.authorId))
    .where(
      and(threadVisibleSql(who), eq(channels.archived, false), gt(threads.createdAt, since), ne(threads.authorId, who.memberId)),
    )
    .orderBy(desc(threads.createdAt))
    .limit(CAP);

  const n = sql<number>`count(${posts.id})::int`;
  const activeRows = await db
    .select({ id: threads.id, title: threads.title, channel: channels.name, newReplies: n })
    .from(posts)
    .innerJoin(threads, eq(threads.id, posts.threadId))
    .innerJoin(channels, eq(channels.id, threads.channelId))
    .where(
      and(
        threadVisibleSql(who),
        postVisibleSql(who),
        eq(channels.archived, false),
        lte(threads.createdAt, since),
        gt(posts.createdAt, since),
        eq(posts.isOpening, false),
        ne(posts.authorId, who.memberId),
      ),
    )
    .groupBy(threads.id, channels.name)
    .orderBy(desc(n), desc(threads.lastActivityAt))
    .limit(CAP);
  const calendarOn = await isFeatureEnabled("calendar");
  const upcomingEvents = calendarOn
    ? (await listDigestEvents(who)).map((e) => ({ id: e.id, title: e.title, startsAt: e.startsAt, allDay: e.allDay }))
    : [];
  const newEvents = calendarOn ? await listNewEvents(who, since) : [];
  return {
    newThreads: newRows,
    active: activeRows,
    newPhotos: (await isFeatureEnabled("gallery")) ? await countNewPhotos(since, who.memberId) : 0,
    newEvents,
    upcomingEvents,
  };
}

/** Events added since `since` that the member can see and that are not cancelled. */
async function listNewEvents(who: Caller, since: Date): Promise<DigestEvent[]> {
  return getDb()
    .select({ id: events.id, title: events.title, startsAt: events.startsAt, allDay: events.allDay })
    .from(events)
    .where(and(gt(events.createdAt, since), isNull(events.cancelledAt), who.isOfficer ? undefined : eq(events.visibility, "all")))
    .orderBy(asc(events.startsAt))
    .limit(CAP);
}

export const digestIsEmpty = (d: Digest) => !d.newThreads.length && !d.active.length && !d.newPhotos && !d.newEvents?.length;

const eventWhen = (e: DigestEvent) =>
  new Intl.DateTimeFormat("en-US", e.allDay ? { weekday: "short", month: "short", day: "numeric", timeZone: appTz() } : { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short", timeZone: appTz() }).format(e.startsAt) +
  (e.allDay ? " (all day)" : "");

export type DigestBrand = { siteName: string; primaryColor: string };

/** Pure: subject/text/html for a digest. */
export function renderDigest(
  d: Digest,
  base = baseUrl(),
  brand: DigestBrand = { siteName: DEFAULT_SITE_NAME, primaryColor: DEFAULT_PRIMARY },
  unsubscribeUrl?: string,
) {
  const { siteName } = brand;
  const color = esc(brand.primaryColor);
  const link = (id: string) => `${base}/t/${id}`;
  const subject = `Your ${siteName} Weekly Digest`;
  const settings = `${base}/profile`;
  const tl = d.newThreads.map((t) => `- ${t.title} (${t.channel}, by ${t.author}, ${plural(t.replies, "reply", "replies")})\n  ${link(t.id)}`);
  const al = d.active.map((t) => `- ${t.title} (${t.channel}, ${plural(t.newReplies, "new reply", "new replies")})\n  ${link(t.id)}`);
  const events = d.upcomingEvents ?? [];
  const added = d.newEvents ?? [];
  const eventLink = (id: string) => `${base}/calendar/${id}`;
  const photoLine = `${plural(d.newPhotos ?? 0, "new photo", "new photos")} in the gallery`;
  const text = [
    `Here is what happened on ${siteName} this past week.`,
    d.newThreads.length ? `\nNew threads\n${tl.join("\n")}` : "",
    d.active.length ? `\nActive discussions\n${al.join("\n")}` : "",
    d.newPhotos ? `\nGallery\n- ${photoLine}\n  ${base}/gallery` : "",
    added.length ? `\nNew events\n${added.map((e) => `- ${e.title} (${eventWhen(e)})\n  ${eventLink(e.id)}`).join("\n")}` : "",
    events.length ? `\nUpcoming events\n${events.map((e) => `- ${e.title} (${eventWhen(e)})\n  ${eventLink(e.id)}`).join("\n")}` : "",
    `\nChange your email settings: ${settings}`,
    unsubscribeUrl ? `Unsubscribe from the Weekly Digest: ${unsubscribeUrl}` : "",
  ].join("\n");
  const li2 = (href: string, title: string, meta: string) =>
    `<li style="margin:0 0 8px"><a href="${esc(href)}" style="color:${color};font-weight:600">${esc(title)}</a><br><span style="color:#666;font-size:13px">${esc(meta)}</span></li>`;
  const li = (id: string, title: string, meta: string) =>
    `<li style="margin:0 0 8px"><a href="${esc(link(id))}" style="color:${color};font-weight:600">${esc(title)}</a><br><span style="color:#666;font-size:13px">${esc(meta)}</span></li>`;
  const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;color:#222">
<h2 style="color:${color};margin:0 0 12px">${esc(siteName)} Weekly Digest</h2>
<p>Here is what happened in the portal this past week.</p>
${d.newThreads.length ? `<h3>New threads</h3><ul style="padding-left:18px">${d.newThreads.map((t) => li(t.id, t.title, `${t.channel} · by ${t.author} · ${plural(t.replies, "reply", "replies")}`)).join("")}</ul>` : ""}
${d.active.length ? `<h3>Active discussions</h3><ul style="padding-left:18px">${d.active.map((t) => li(t.id, t.title, `${t.channel} · ${plural(t.newReplies, "new reply", "new replies")}`)).join("")}</ul>` : ""}
${d.newPhotos ? `<h3>Gallery</h3><p><a href="${esc(base + "/gallery")}" style="color:${color};font-weight:600">${esc(photoLine)}</a></p>` : ""}
${added.length ? `<h3>New events</h3><ul style="padding-left:18px">${added.map((e) => li2(eventLink(e.id), e.title, eventWhen(e))).join("")}</ul>` : ""}
${events.length ? `<h3>Upcoming events</h3><ul style="padding-left:18px">${events.map((e) => li2(eventLink(e.id), e.title, eventWhen(e))).join("")}</ul>` : ""}
<p style="color:#666;font-size:12px;margin-top:24px">You get this from ${esc(siteName)} because "Send Weekly Digest email" is on in your profile. <a href="${esc(settings)}">Change your email settings</a>.${unsubscribeUrl ? ` <a href="${esc(unsubscribeUrl)}">Unsubscribe from the Weekly Digest</a>.` : ""}</p>
</div>`;
  return { subject, text, html };
}

/**
 * Send the Weekly Digest to every member who has it on ("Send Weekly Digest email", default on) and has signed in
 * at least once. The email mode doesn't matter. Returns counts.
 */
export async function runWeeklyDigest(now = new Date()) {
  const db = getDb();
  const recipients = await db
    .select({ id: members.id, role: members.role, last: notificationPrefs.lastDigestAt })
    .from(members)
    .leftJoin(notificationPrefs, eq(notificationPrefs.memberId, members.id))
    .where(
      and(
        eq(members.status, "active"),
        isNotNull(members.userId),
        isNotNull(members.lastSeenAt),
        or(isNull(notificationPrefs.memberId), eq(notificationPrefs.weeklyDigest, true)),
      ),
    );
  const due = recipients.filter((m) => !m.last || now.getTime() - m.last.getTime() >= MIN_GAP_MS);
  const emails = new Map<string, string>();
  const ids = due.map((m) => m.id);
  for (let n = 0; n < ids.length; n += 1000) {
    const rows = await db
      .select({ memberId: memberEmails.memberId, email: memberEmails.email })
      .from(memberEmails)
      .where(inArray(memberEmails.memberId, ids.slice(n, n + 1000)))
      .orderBy(sql`${memberEmails.isPrimary} desc, (${memberEmails.kind} = 'login') desc`);
    for (const r of rows) if (!emails.has(r.memberId)) emails.set(r.memberId, r.email);
  }

  const brand = await getBranding();
  let sent = 0;
  let skipped = 0;
  for (const m of due) {
    const to = emails.get(m.id);
    const since = m.last ?? new Date(now.getTime() - WEEK_MS);
    const digest = to ? await buildDigest({ memberId: m.id, isOfficer: m.role === "officer" }, since) : null;
    if (!to || !digest || digestIsEmpty(digest)) {
      skipped++;
      continue;
    }
    const token = signUnsubscribeToken(m.id, "digest-unsubscribe", now.getTime());
    const unsubscribe = `${baseUrl()}/unsubscribe/digest?t=${encodeURIComponent(token)}`;
    const mail = {
      to,
      ...renderDigest(digest, undefined, brand, unsubscribe),
      // RFC 8058 one-click: the Unsubscribe button in Gmail / Apple Mail POSTs here without opening the site
      headers: {
        "List-Unsubscribe": `<${baseUrl()}/api/unsubscribe/digest?t=${encodeURIComponent(token)}>`,
        "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
      },
    };
    // Queue the mail and mark the member as sent together: a run cut short (timeout, error) leaves the rest unmarked,
    // so the next run picks them up.
    await db.transaction(async (tx) => {
      await queueEmailIn(tx, mail);
      await tx
        .insert(notificationPrefs)
        .values({ memberId: m.id, lastDigestAt: now })
        .onConflictDoUpdate({ target: notificationPrefs.memberId, set: { lastDigestAt: now } });
    });
    sent++;
  }
  await sendQueued(sent);
  return { sent, skipped };
}

/** Turn the Weekly Digest off for a member (unsubscribe link or one-click header). Changes nothing else. */
export async function setWeeklyDigest(memberId: string, on: boolean, via: "profile" | "unsubscribe-link"): Promise<void> {
  await getDb().transaction(async (tx) => {
    await tx
      .insert(notificationPrefs)
      .values({ memberId, weeklyDigest: on })
      .onConflictDoUpdate({ target: notificationPrefs.memberId, set: { weeklyDigest: on } });
    await audit(tx, { actorId: memberId, action: on ? "digest.subscribe" : "digest.unsubscribe", tableName: "notification_prefs", rowId: memberId, newValue: { weeklyDigest: on, via } });
  });
}
