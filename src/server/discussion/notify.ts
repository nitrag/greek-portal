import { and, eq, inArray, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { members, memberEmails, notificationPrefs, notifications } from "@/db/schema";
import { DEFAULT_NOTIFICATION_MODE } from "@/lib/notification-modes";
import { enqueueEmails } from "@/server/email";
import { getBranding } from "@/server/branding";
import { stripMentions } from "@/lib/mentions";
import { nameSql } from "./read";

type Kind = "mention" | "reply" | "announcement";

export type NotifyInput = {
  /** a hidden thread notifies nobody (its author can still post in it, but only officers can read it) */
  thread: { id: string; title: string; type: string; hidden?: boolean };
  postId: string;
  body: string;
  actorId: string;
  /** audience restricted to officers (private channel or thread) */
  officersOnly: boolean;
  isNewThread: boolean;
  mentionedIds: string[];
  /** people who get a "reply" notification (thread author, parent post author) */
  replyToIds: string[];
};

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const baseUrl = () => (process.env.BETTER_AUTH_URL || "http://localhost:3100").replace(/\/$/, "");

const RANK: Record<Kind, number> = { mention: 3, announcement: 2, reply: 1 };

/**
 * Create in-app notifications and enqueue emails. Best effort: never throws.
 * Priority per person: mention > announcement > reply. The actor is never notified. Hidden threads notify nobody.
 */
export async function notifyForPost(i: NotifyInput): Promise<void> {
  if (i.thread.hidden) return;
  try {
    const db = getDb();
    const want = new Map<string, Kind>();
    const add = (id: string, k: Kind) => {
      if (id === i.actorId) return;
      const cur = want.get(id);
      if (!cur || RANK[k] > RANK[cur]) want.set(id, k);
    };
    for (const id of i.replyToIds) add(id, "reply");
    for (const id of i.mentionedIds) add(id, "mention");

    // Announcement: everyone who can see the thread.
    if (i.isNewThread && i.thread.type === "announcement") {
      const audience = await db
        .select({ id: members.id })
        .from(members)
        .where(and(eq(members.status, "active"), i.officersOnly ? eq(members.role, "officer") : undefined));
      for (const a of audience) add(a.id, "announcement");
    }
    if (!want.size) return;

    // Only active members who can see the thread.
    const ids = [...want.keys()];
    const eligible: { id: string }[] = [];
    for (let n = 0; n < ids.length; n += 1000) {
      eligible.push(
        ...(await db
          .select({ id: members.id })
          .from(members)
          .where(
            and(
              inArray(members.id, ids.slice(n, n + 1000)),
              eq(members.status, "active"),
              i.officersOnly ? eq(members.role, "officer") : undefined,
            ),
          )),
      );
    }
    const recipients = eligible.map((e) => ({ id: e.id, kind: want.get(e.id)! }));
    if (!recipients.length) return;

    for (let n = 0; n < recipients.length; n += 500) {
      await db.insert(notifications).values(
        recipients.slice(n, n + 500).map((r) => ({
          memberId: r.id,
          kind: r.kind,
          threadId: i.thread.id,
          postId: i.postId,
          actorId: i.actorId,
        })),
      );
    }

    // Emails per preference.
    const rIds = recipients.map((r) => r.id);
    const prefs = new Map<string, string>();
    const emails = new Map<string, string>();
    for (let n = 0; n < rIds.length; n += 1000) {
      const chunk = rIds.slice(n, n + 1000);
      for (const p of await db.select().from(notificationPrefs).where(inArray(notificationPrefs.memberId, chunk))) {
        prefs.set(p.memberId, p.mode);
      }
      const rows = await db
        .select({ memberId: memberEmails.memberId, email: memberEmails.email, isPrimary: memberEmails.isPrimary, kind: memberEmails.kind })
        .from(memberEmails)
        .where(inArray(memberEmails.memberId, chunk))
        .orderBy(sql`${memberEmails.isPrimary} desc, (${memberEmails.kind} = 'login') desc`);
      for (const r of rows) if (!emails.has(r.memberId)) emails.set(r.memberId, r.email);
    }
    const { siteName } = await getBranding();
    const [actor] = await db.select({ name: nameSql }).from(members).where(eq(members.id, i.actorId));
    const actorName = actor?.name ?? "Someone";
    const url = `${baseUrl()}/t/${i.thread.id}#post-${i.postId}`;
    const excerpt = stripMentions(i.body).replace(/\s+/g, " ").trim().slice(0, 300);

    const mails = recipients.flatMap((r) => {
      const mode = prefs.get(r.id) ?? DEFAULT_NOTIFICATION_MODE;
      const to = emails.get(r.id);
      if (!to || mode === "off") return [];
      // weekly_digest: mentions + announcements now, replies roll into the weekly summary
      if (mode !== "instant" && r.kind === "reply") return [];
      const what =
        r.kind === "mention"
          ? `${actorName} mentioned you in`
          : r.kind === "announcement"
            ? `New announcement from ${actorName}:`
            : `${actorName} replied in`;
      const subject = `${r.kind === "announcement" ? "Announcement" : r.kind === "mention" ? "Mention" : "Reply"}: ${i.thread.title}`;
      return [
        {
          to,
          subject,
          text: `${what} "${i.thread.title}"\n\n${excerpt}\n\nView it: ${url}\n\nYou can change email notifications in your profile.\n\n${siteName}`,
          html: `<p>${esc(what)} <strong>${esc(i.thread.title)}</strong></p><blockquote style="color:#444;border-left:3px solid #ccc;margin:0;padding-left:12px">${esc(excerpt)}</blockquote><p><a href="${esc(url)}">View the discussion</a></p><p style="color:#666;font-size:12px">You can change email notifications in your profile. Sent by ${esc(siteName)}.</p>`,
        },
      ];
    });
    await enqueueEmails(mails);
  } catch (e) {
    console.error("notification failed", e);
  }
}
