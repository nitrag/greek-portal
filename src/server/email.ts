import nodemailer, { type Transporter } from "nodemailer";
import { after } from "next/server";
import { and, asc, eq, lte, sql } from "drizzle-orm";
import { getDb, type Db, type Tx } from "@/db";
import { emailQueue } from "@/db/schema";

const MAX_ATTEMPTS = 5;

type Mail = { to: string; subject: string; html: string; text: string };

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
  });
  await drainFor(1, opts);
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
  await db.transaction(async (tx) => {
    const rows = await tx
      .select()
      .from(emailQueue)
      .where(and(eq(emailQueue.status, "queued"), lte(emailQueue.sendAfter, sql`now()`)))
      .orderBy(asc(emailQueue.createdAt))
      .limit(limit)
      .for("update", { skipLocked: true });
    for (const row of rows) {
      if (Date.now() > deadline) break;
      try {
        await getTransport().sendMail({
          from: process.env.MAIL_FROM || "no-reply@localhost",
          to: row.toEmail,
          subject: row.subject,
          html: row.bodyHtml,
          text: row.bodyText,
        });
        await tx
          .update(emailQueue)
          .set({ status: "sent", sentAt: new Date(), attempts: row.attempts + 1, lastError: null })
          .where(eq(emailQueue.id, row.id));
        sent++;
      } catch (e) {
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
        failed++;
      }
    }
  });
  return { sent, failed };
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
