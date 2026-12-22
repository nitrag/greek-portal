import { after } from "next/server";
import { and, asc, eq, gt, inArray, isNull, lte } from "drizzle-orm";
import { getDb } from "@/db";
import { notifications, orgSettings } from "@/db/schema";
import { appTz } from "@/lib/calendar";
import { SUMMARY_STATE_KEY, summaryDue } from "@/lib/notification-settings";
import { unreadNotificationCount } from "./discussion/read";
import { drainEmailQueue, drainMode, queueEmailIn, queueNotificationEmailsIn } from "./email";
import { readNotificationSettings } from "./notification-settings";
import {
  baseUrl,
  blockedReason,
  emailAllowed,
  groupKey,
  loadNotificationDetails,
  memberEmailMap,
  pushAllowed,
  renderNotification,
  type NotificationDetail,
} from "./notify-render";
import { membersWithPush, sendPush } from "./push";
import { renderMorningSummary } from "./notify-summary";
import { remindOfficersOfPendingRequests } from "./requests";

/** Push links are site-relative: the service worker opens them on whatever origin the app was installed from. */
const sitePath = (url: string) => {
  const u = new URL(url);
  return `${u.pathname}${u.search}${u.hash}`;
};

const BATCH = 500;
/** Notifications older than this when first seen (the cron was down) are never sent. */
const STALE_MS = 24 * 3600_000;

async function live(ids: string[]): Promise<NotificationDetail[]> {
  const details = await loadNotificationDetails(ids);
  const out: NotificationDetail[] = [];
  for (const d of details.values()) if (!(await blockedReason(d))) out.push(d);
  return out;
}

function groupBy<T>(items: T[], key: (t: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const it of items) m.set(key(it), [...(m.get(key(it)) ?? []), it]);
  return m;
}

/** Queue emails for these notifications (if the member's email mode allows them) and stamp `emailed_at`. */
async function queueEmails(items: NotificationDetail[], now: Date): Promise<number> {
  const allowed = items.filter(emailAllowed);
  if (!allowed.length) return 0;
  const emails = await memberEmailMap(allowed.map((d) => d.memberId));
  const rows = allowed.filter((d) => emails.has(d.memberId)).map((d) => ({ to: emails.get(d.memberId)!, notificationId: d.id }));
  if (!rows.length) return 0;
  await getDb().transaction(async (tx) => {
    await queueNotificationEmailsIn(tx, rows);
    await tx.update(notifications).set({ emailedAt: now }).where(inArray(notifications.id, rows.map((r) => r.notificationId)));
  });
  return rows.length;
}

/**
 * Step 1: first delivery. Claims undelivered notifications (`dispatched_at`), then per member: a push user (working
 * device + push mode covers the kind) gets one push per thread/photo/event and no email yet; if every device fails,
 * or the member has no push, the email is queued per their email mode.
 */
async function dispatchNew(now: Date) {
  let pushed = 0;
  let emailed = 0;
  let claimedTotal = 0;
  for (let pass = 0; pass < 20; pass++) {
    const claimed = await getDb().transaction(async (tx) => {
      const rows = await tx
        .select({ id: notifications.id, createdAt: notifications.createdAt, readAt: notifications.readAt })
        .from(notifications)
        .where(isNull(notifications.dispatchedAt))
        .orderBy(asc(notifications.createdAt))
        .limit(BATCH)
        .for("update", { skipLocked: true });
      if (rows.length) await tx.update(notifications).set({ dispatchedAt: now }).where(inArray(notifications.id, rows.map((r) => r.id)));
      return rows;
    });
    claimedTotal += claimed.length;
    const fresh = claimed.filter((r) => !r.readAt && now.getTime() - r.createdAt.getTime() < STALE_MS).map((r) => r.id);
    const items = await live(fresh);
    const pushUsers = await membersWithPush(items.filter(pushAllowed).map((d) => d.memberId));
    const toEmail: NotificationDetail[] = [];
    const pushGroups = groupBy(
      items.filter((d) => pushAllowed(d) && pushUsers.has(d.memberId)),
      (d) => `${d.memberId}|${groupKey(d)}`,
    );
    toEmail.push(...items.filter((d) => !(pushAllowed(d) && pushUsers.has(d.memberId))));
    for (const group of pushGroups.values()) {
      group.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
      const d = group[group.length - 1];
      const r = await renderNotification(group);
      const badge = await unreadNotificationCount({ memberId: d.memberId, isOfficer: d.recipient.isOfficer }).catch(() => undefined);
      const ok = await sendPush(d.memberId, { title: r.subject, body: r.excerpt ? `${r.what}: ${r.excerpt}` : r.what, url: sitePath(r.url), tag: groupKey(d), badge });
      if (ok) {
        await getDb().update(notifications).set({ pushedAt: now }).where(inArray(notifications.id, group.map((g) => g.id)));
        pushed += group.length;
      } else {
        toEmail.push(...group); // every device failed: email now
      }
    }
    emailed += await queueEmails(toEmail, now);
    if (claimed.length < BATCH) break;
  }
  return { dispatched: claimedTotal, pushed, emailed };
}

/**
 * Step 2: pushed but still unread after the admin-set delay → email (if the member's email mode allows it).
 * `emailed_at` is stamped either way, so each notification is considered once.
 */
async function emailFallback(now: Date) {
  const { emailFallbackMinutes } = await readNotificationSettings();
  const cutoff = new Date(now.getTime() - emailFallbackMinutes * 60_000);
  let emailed = 0;
  for (let pass = 0; pass < 20; pass++) {
    const ids = await getDb().transaction(async (tx) => {
      const rows = await tx
        .select({ id: notifications.id })
        .from(notifications)
        .where(and(lte(notifications.pushedAt, cutoff), isNull(notifications.emailedAt), isNull(notifications.readAt)))
        .limit(BATCH)
        .for("update", { skipLocked: true });
      if (rows.length) await tx.update(notifications).set({ emailedAt: now }).where(inArray(notifications.id, rows.map((r) => r.id)));
      return rows.map((r) => r.id);
    });
    emailed += await queueEmails(await live(ids), now);
    if (ids.length < BATCH) break;
  }
  return emailed;
}

/**
 * Step 3: at the first run after 9am (app time zone), once a day, each push user with unread notifications from the
 * last 24 hours gets one summary email of them (only kinds their email mode allows; email mode "None" gets none).
 */
async function morningSummary(now: Date) {
  const tz = appTz();
  const db = getDb();
  await db.insert(orgSettings).values({ key: SUMMARY_STATE_KEY, value: { lastDate: null } }).onConflictDoNothing();
  return db.transaction(async (tx) => {
    const [row] = await tx.select({ value: orgSettings.value }).from(orgSettings).where(eq(orgSettings.key, SUMMARY_STATE_KEY)).for("update");
    const last = (row?.value as { lastDate?: string | null } | undefined)?.lastDate ?? null;
    const { due, today } = summaryDue(now, tz, last);
    if (!due) return 0;
    const rows = await tx
      .select({ id: notifications.id, memberId: notifications.memberId })
      .from(notifications)
      .where(and(isNull(notifications.readAt), isNull(notifications.summarizedAt), gt(notifications.createdAt, new Date(now.getTime() - STALE_MS))));
    const pushUsers = await membersWithPush(rows.map((r) => r.memberId));
    const items = (await live(rows.filter((r) => pushUsers.has(r.memberId)).map((r) => r.id))).filter(emailAllowed);
    const emails = await memberEmailMap(items.map((d) => d.memberId));
    let sent = 0;
    for (const [memberId, list] of groupBy(items, (d) => d.memberId)) {
      const to = emails.get(memberId);
      if (!to) continue;
      const groups = [...groupBy(list, groupKey).values()].map((g) => g.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime()));
      const rendered = await Promise.all(groups.map(async (g) => ({ kind: g[g.length - 1].kind, r: await renderNotification(g) })));
      await queueEmailIn(tx, { to, ...(await renderMorningSummary(rendered, list.length, baseUrl())) });
      await tx.update(notifications).set({ summarizedAt: now }).where(inArray(notifications.id, list.map((d) => d.id)));
      sent++;
    }
    await tx.update(orgSettings).set({ value: { lastDate: today }, updatedAt: now }).where(eq(orgSettings.key, SUMMARY_STATE_KEY));
    return sent;
  });
}

export type DeliveryResult = {
  dispatched: number;
  pushed: number;
  emailed: number;
  fallbackEmails: number;
  summaries: number;
  /** officer reminders about pending access requests (once a day) */
  requestReminders: number;
  mail: { sent: number; failed: number; skipped: number };
};

/**
 * The notify cron (/api/cron/notify, every ~5 minutes): deliver, fall back to email, summarise, remind officers of
 * pending access requests, send the queue. `daily` (the once-a-day /api/cron/email) sends that reminder at any hour.
 */
export async function runNotificationDelivery(opts: { now?: Date; summary?: boolean; daily?: boolean } = {}): Promise<DeliveryResult> {
  const now = opts.now ?? new Date();
  const first = await dispatchNew(now);
  const fallbackEmails = await emailFallback(now);
  const summaries = opts.summary === false ? 0 : await morningSummary(now);
  const requestReminders = opts.summary === false ? 0 : await remindOfficersOfPendingRequests(now, { daily: opts.daily });
  const mail = await drainEmailQueue();
  return { ...first, fallbackEmails, summaries, requestReminders, mail };
}

/**
 * After notifications are created. Production waits for the notify cron, except with EAGER_DRAIN_EMAIL=true (hosts
 * with only daily crons), which delivers right after the response. Outside production delivery is inline, so
 * Mailpit shows emails at once; set NOTIFY_DELIVERY=cron to test the cron flow locally. Never throws.
 */
export async function scheduleNotificationDelivery(): Promise<void> {
  if (process.env.NOTIFY_DELIVERY === "cron") return;
  const mode = drainMode();
  if (mode === "none") return;
  const run = () =>
    runNotificationDelivery({ summary: false }).catch((e) => {
      console.error("notification delivery failed", e);
    });
  if (mode === "inline") {
    await run();
    return;
  }
  try {
    after(run);
  } catch {
    await run(); // outside a request scope (CLI scripts)
  }
}
