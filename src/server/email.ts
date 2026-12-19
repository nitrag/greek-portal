import nodemailer, { type Transporter } from "nodemailer";
import { after } from "next/server";
import { and, asc, eq, inArray, lte, sql } from "drizzle-orm";
import { getDb, type Db, type Tx } from "@/db";
import { emailQueue } from "@/db/schema";
import { blockedReason, emailAllowed, groupKey, loadNotificationDetails, notificationEmail, renderNotification, type NotificationDetail } from "./notify-render";

const MAX_ATTEMPTS = 5;

type Mail = { to: string; subject: string; html: string; text: string; headers?: Record<string, string> };

let transport: Transporter | undefined;
function getTransport() {
  return (transport ??= nodemailer.createTransport({
    host: process.env.SMTP_HOST || "localhost",
    port: Number(process.env.SMTP_PORT || 1025),
    secure: process.env.SMTP_SECURE === "true",
    auth: process.env.SMTP_USER
      ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS ?? "" }
      : undefined,
  }));
}

type DrainMode = "inline" | "after" | "none";

/**
 * When to send what was just queued:
 * - `drainNow` given: inline (true) or not at all (false).
 * - outside production: inline, so Mailpit shows the message.
 * - production with EAGER_DRAIN_EMAIL=true: right after the response (for hosts with only daily crons).
 * - otherwise: leave it for the /api/cron/email scheduler.
 */
export function drainMode(opts: { drainNow?: boolean } = {}): DrainMode {
  if (opts.drainNow !== undefined) return opts.drainNow ? "inline" : "none";
  if (process.env.NODE_ENV !== "production") return "inline";
  return process.env.EAGER_DRAIN_EMAIL === "true" ? "after" : "none";
}

/** Drain until a pass does nothing (or `maxPasses`). Never throws. */
async function drainAll(maxPasses: number) {
  for (let i = 0; i < maxPasses; i++) {
    const r = await drainEmailQueue().catch((e) => {
      console.error("email drain failed", e);
      return { sent: 0, failed: 0 };
    });
    if (r.sent + r.failed === 0) break;
  }
}

/** Send after the current response; outside a request scope (CLI scripts) send inline instead. */
export async function scheduleEmailDrain(maxPasses: number) {
  try {
    after(() => drainAll(maxPasses));
  } catch {
    await drainAll(maxPasses);
  }
}

async function drainFor(count: number, opts: { drainNow?: boolean }) {
  const passes = Math.ceil(count / 200) + 1;
  const mode = drainMode(opts);
  if (mode === "inline") await drainAll(passes);
  else if (mode === "after") await scheduleEmailDrain(passes);
}

/**
 * Send one email right now over SMTP, without the queue (sign-in links and codes: they must not wait behind a
 * backlog, and a stale retry from the cron is useless). Throws if SMTP refuses it, so the caller can tell the user.
 */
export async function sendEmailNow(mail: Mail) {
  await getTransport().sendMail({
    from: process.env.MAIL_FROM || "no-reply@localhost",
    to: mail.to.toLowerCase(),
    subject: mail.subject,
    html: mail.html,
    text: mail.text,
  });
}

/** Queue an email, then send it according to `drainMode`. */
export async function enqueueEmail(mail: Mail, opts: { drainNow?: boolean } = {}) {
  await getDb().insert(emailQueue).values({
    toEmail: mail.to.toLowerCase(),
    subject: mail.subject,
    bodyHtml: mail.html,
    bodyText: mail.text,
    headers: mail.headers ?? null,
  });
  await drainFor(1, opts);
}

type QueueRow = typeof emailQueue.$inferSelect;
type SendUnit = { rows: QueueRow[]; mail: Mail; renderError?: unknown } | { rows: QueueRow[]; skip: string };

/**
 * Turn due rows into emails. Rows with a `notification_id` are rendered now from current data (an edit before the
 * drain is reflected; a hidden thread, removed photo, read notification or changed email mode is skipped), and
 * rows for the same recipient and thread (or photo, event, upload batch) merge into one email.
 */
async function sendUnits(rows: QueueRow[]): Promise<SendUnit[]> {
  const units: SendUnit[] = [];
  const notifRows = rows.filter((r) => r.notificationId);
  for (const r of rows) {
    if (!r.notificationId) units.push({ rows: [r], mail: { to: r.toEmail, subject: r.subject ?? "", html: r.bodyHtml ?? "", text: r.bodyText ?? "", headers: r.headers ?? undefined } });
  }
  if (!notifRows.length) return units;
  const details = await loadNotificationDetails(notifRows.map((r) => r.notificationId!));
  const groups = new Map<string, { rows: QueueRow[]; details: NotificationDetail[] }>();
  for (const r of notifRows) {
    const d = details.get(r.notificationId!);
    const blocked = !d ? "notification gone" : ((await blockedReason(d)) ?? (emailAllowed(d) ? null : "email mode excludes it"));
    if (blocked || !d) {
      units.push({ rows: [r], skip: blocked ?? "notification gone" });
      continue;
    }
    const key = `${r.toEmail}|${groupKey(d)}`;
    const g = groups.get(key) ?? { rows: [], details: [] };
    g.rows.push(r);
    g.details.push(d);
    groups.set(key, g);
  }
  for (const g of groups.values()) {
    g.details.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
    try {
      units.push({ rows: g.rows, mail: await notificationEmail(g.rows[0].toEmail, await renderNotification(g.details)) });
    } catch (e) {
      // counts as a failed attempt, like an SMTP error
      units.push({ rows: g.rows, mail: { to: g.rows[0].toEmail, subject: "", html: "", text: "" }, renderError: e });
    }
  }
  return units;
}

/**
 * Send queued emails that are due. Returns counts. Stops after `limit` rows or
 * `budgetMs` of wall-clock time (keeps a cron invocation inside serverless limits);
 * leftover rows stay queued for the next run.
 */
export async function drainEmailQueue(limit = 200, budgetMs = 40_000) {
  const db = getDb();
  const deadline = Date.now() + budgetMs;
  let sent = 0;
  let failed = 0;
  let skipped = 0;
  await db.transaction(async (tx) => {
    const rows = await tx
      .select()
      .from(emailQueue)
      .where(and(eq(emailQueue.status, "queued"), lte(emailQueue.sendAfter, sql`now()`)))
      .orderBy(asc(emailQueue.createdAt))
      .limit(limit)
      .for("update", { skipLocked: true });
    const ids = (u: SendUnit) => inArray(emailQueue.id, u.rows.map((r) => r.id));
    for (const unit of await sendUnits(rows)) {
      if (Date.now() > deadline) break;
      if ("skip" in unit) {
        await tx.update(emailQueue).set({ status: "skipped", lastError: unit.skip }).where(ids(unit));
        skipped += unit.rows.length;
        continue;
      }
      try {
        if (unit.renderError) throw unit.renderError;
        await getTransport().sendMail({
          from: process.env.MAIL_FROM || "no-reply@localhost",
          to: unit.mail.to,
          subject: unit.mail.subject,
          html: unit.mail.html,
          text: unit.mail.text,
          headers: unit.mail.headers,
        });
        for (const row of unit.rows) {
          await tx
            .update(emailQueue)
            .set({ status: "sent", sentAt: new Date(), attempts: row.attempts + 1, lastError: null })
            .where(eq(emailQueue.id, row.id));
        }
        sent++;
      } catch (e) {
        for (const row of unit.rows) {
          const attempts = row.attempts + 1;
          await tx
            .update(emailQueue)
            .set({
              attempts,
              status: attempts >= MAX_ATTEMPTS ? "failed" : "queued",
              lastError: String(e instanceof Error ? e.message : e).slice(0, 500),
              sendAfter: new Date(Date.now() + attempts * attempts * 60_000),
            })
            .where(eq(emailQueue.id, row.id));
        }
        failed++;
      }
    }
  });
  return { sent, failed, skipped };
}

/** Queue notification emails (rendered when sent) on the given handle. */
export async function queueNotificationEmailsIn(tx: Db | Tx, rows: { to: string; notificationId: string }[]) {
  for (let n = 0; n < rows.length; n += 500) {
    await tx.insert(emailQueue).values(rows.slice(n, n + 500).map((r) => ({ toEmail: r.to.toLowerCase(), notificationId: r.notificationId })));
  }
}

/**
 * Queue one email on the given handle, without sending: pass a transaction so the row commits with related changes.
 * Call `sendQueued` once the transactions are done.
 */
export async function queueEmailIn(tx: Db | Tx, mail: Mail) {
  await tx.insert(emailQueue).values({
    toEmail: mail.to.toLowerCase(),
    subject: mail.subject,
    bodyHtml: mail.html,
    bodyText: mail.text,
    headers: mail.headers ?? null,
  });
}

/** Send `count` emails queued with `queueEmailIn`, according to `drainMode`. */
export async function sendQueued(count: number, opts: { drainNow?: boolean } = {}) {
  if (count > 0) await drainFor(count, opts);
}

/** Queue many emails (batched inserts), then send them according to `drainMode`. */
export async function enqueueEmails(mails: Mail[], opts: { drainNow?: boolean } = {}) {
  if (!mails.length) return;
  const db = getDb();
  for (let i = 0; i < mails.length; i += 500) {
    await db.insert(emailQueue).values(
      mails.slice(i, i + 500).map((m) => ({
        toEmail: m.to.toLowerCase(),
        subject: m.subject,
        bodyHtml: m.html,
        bodyText: m.text,
      })),
    );
  }
  await drainFor(mails.length, opts);
}
