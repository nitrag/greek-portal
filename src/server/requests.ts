import { type AnyColumn, and, asc, desc, eq, gte, ilike, inArray, isNotNull, notExists, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { z } from "zod";
import { getDb } from "@/db";
import { accessRequests, members, memberEmails, orgSettings } from "@/db/schema";
import { appTz } from "@/lib/calendar";
import { summaryDue } from "@/lib/notification-settings";
import { audit } from "./audit";
import { composeApprovalEmail, composePendingRequestsEmail } from "./access-email";
import { getBranding } from "./branding";
import { queueEmailIn, sendQueued } from "./email";
import { baseUrl, memberEmailMap } from "./notify-render";
import type { ActionResult } from "./members";

export async function listPendingRequests() {
  return getDb()
    .select()
    .from(accessRequests)
    .where(
      and(
        eq(accessRequests.status, "pending"),
        // a stale request from a user who is already an active member (e.g. a first-sign-in race) needs no decision
        notExists(
          getDb()
            .select({ one: sql`1` })
            .from(members)
            .where(and(eq(members.userId, accessRequests.userId), eq(members.status, "active"))),
        ),
      ),
    )
    .orderBy(asc(accessRequests.createdAt));
}

const RECENT_DAYS = 30;

/** Display name for a members table (or alias): preferred first name if set, else first name, then last name. */
const displayNameSql = (t: { preferredName: AnyColumn; firstName: AnyColumn; lastName: AnyColumn }) =>
  sql<string | null>`coalesce(nullif(trim(${t.preferredName}), ''), ${t.firstName}) || ' ' || ${t.lastName}`;

/** Requests approved in the last 30 days (newest first), with the linked member and the approving officer. */
export async function listRecentApprovals(limit = 20) {
  const decider = alias(members, "decider");
  return getDb()
    .select({
      id: accessRequests.id,
      name: accessRequests.name,
      email: accessRequests.email,
      decidedAt: accessRequests.decidedAt,
      memberId: members.id,
      memberName: displayNameSql(members),
      deciderName: displayNameSql(decider),
    })
    .from(accessRequests)
    .leftJoin(members, eq(members.id, accessRequests.linkedMemberId))
    .leftJoin(decider, eq(decider.id, accessRequests.decidedBy))
    .where(
      and(
        eq(accessRequests.status, "approved"),
        isNotNull(accessRequests.decidedAt),
        gte(accessRequests.decidedAt, new Date(Date.now() - RECENT_DAYS * 24 * 3600_000)),
      ),
    )
    .orderBy(desc(accessRequests.decidedAt))
    .limit(limit);
}

export const REQUEST_REMINDER_STATE_KEY = "access_request_reminder";

/**
 * Once a day, while access requests are pending, queue one reminder email to each active officer. Runs in the
 * notification delivery pass: on the daily /api/cron/email run (`daily`), or from 9am app time on the frequent
 * /api/cron/notify. The marker in `org_settings` is set even when nothing is pending. Returns emails queued.
 */
export async function remindOfficersOfPendingRequests(now: Date, opts: { daily?: boolean } = {}): Promise<number> {
  const tz = appTz();
  const db = getDb();
  await db.insert(orgSettings).values({ key: REQUEST_REMINDER_STATE_KEY, value: { lastDate: null } }).onConflictDoNothing();
  return db.transaction(async (tx) => {
    const [row] = await tx.select({ value: orgSettings.value }).from(orgSettings).where(eq(orgSettings.key, REQUEST_REMINDER_STATE_KEY)).for("update");
    const last = (row?.value as { lastDate?: string | null } | undefined)?.lastDate ?? null;
    const { due, today } = summaryDue(now, tz, last);
    if (last === today || !(due || opts.daily)) return 0;
    const pending = await listPendingRequests();
    let queued = 0;
    if (pending.length) {
      const officers = await tx
        .select({ id: members.id })
        .from(members)
        .where(and(eq(members.role, "officer"), eq(members.status, "active")));
      const emails = await memberEmailMap(officers.map((o) => o.id));
      const branding = await getBranding();
      const mail = composePendingRequestsEmail({ siteName: branding.siteName, baseUrl: baseUrl(), requests: pending, tz, primaryColor: branding.primaryColor });
      for (const to of new Set(emails.values())) {
        await queueEmailIn(tx, { to, ...mail });
        queued++;
      }
    }
    await tx.update(orgSettings).set({ value: { lastDate: today }, updatedAt: now }).where(eq(orgSettings.key, REQUEST_REMINDER_STATE_KEY));
    return queued;
  });
}

export async function searchMembersForLink(q: string) {
  const term = q.trim();
  if (!term) return [];
  const pat = `%${term.replace(/[\\%_]/g, (m) => "\\" + m)}%`;
  const db = getDb();
  const emailHits = db.select({ id: memberEmails.memberId }).from(memberEmails).where(ilike(memberEmails.email, pat));
  const rows = await db
    .select()
    .from(members)
    .where(
      or(
        ilike(sql`${members.firstName} || ' ' || ${members.lastName}`, pat),
        ilike(sql`${members.preferredName} || ' ' || ${members.lastName}`, pat),
        inArray(members.id, emailHits),
      ),
    )
    .orderBy(asc(members.lastName), asc(members.firstName))
    .limit(10);
  if (!rows.length) return [];
  const emails = await db.select().from(memberEmails).where(inArray(memberEmails.memberId, rows.map((r) => r.id)));
  return rows.map((r) => ({ ...r, emails: emails.filter((e) => e.memberId === r.id).map((e) => e.email) }));
}

export type ApproveInput =
  | { mode: "link"; memberId: string }
  | { mode: "create"; firstName: string; lastName: string };

export async function approveRequest(actorId: string, requestId: string, input: ApproveInput): Promise<ActionResult> {
  if (input.mode === "create") {
    const ok = z.object({ firstName: z.string().trim().min(1), lastName: z.string().trim().min(1) }).safeParse(input);
    if (!ok.success) return { ok: false, error: "First and last name are required" };
  }
  const branding = await getBranding();
  const result = await getDb().transaction(async (tx) => {
    const [req] = await tx.select().from(accessRequests).where(eq(accessRequests.id, requestId)).for("update");
    if (!req || req.status !== "pending") return { ok: false, error: "Request is no longer pending" } as const;

    // the login email must not belong to a different member
    const [emailRow] = await tx.select().from(memberEmails).where(eq(memberEmails.email, req.email));

    let memberId: string;
    let firstName: string;
    if (input.mode === "link") {
      const [target] = await tx.select().from(members).where(eq(members.id, input.memberId)).for("update");
      if (!target) return { ok: false, error: "Member record not found" } as const;
      if (target.userId && target.userId !== req.userId) {
        return { ok: false, error: "That member record is already linked to another account" } as const;
      }
      if (emailRow && emailRow.memberId !== target.id) {
        return { ok: false, error: "This email belongs to a different member record" } as const;
      }
      memberId = target.id;
      firstName = target.preferredName?.trim() || target.firstName;
      await tx
        .update(members)
        .set({ userId: req.userId, status: "active", updatedBy: actorId })
        .where(eq(members.id, memberId));
    } else {
      if (emailRow) return { ok: false, error: "This email already belongs to a member record; link to it instead" } as const;
      const [created] = await tx
        .insert(members)
        .values({ firstName: input.firstName.trim(), lastName: input.lastName.trim(), userId: req.userId, updatedBy: actorId })
        .returning({ id: members.id });
      memberId = created.id;
      firstName = input.firstName.trim();
      await audit(tx, { actorId, action: "members.create", tableName: "members", rowId: memberId, newValue: { from: "access_request", requestId } });
    }

    if (!emailRow) {
      // the address they sign in with becomes the record's primary email (an older primary stays on file, unmarked)
      if (input.mode === "link") {
        await tx.update(memberEmails).set({ isPrimary: false }).where(and(eq(memberEmails.memberId, memberId), eq(memberEmails.isPrimary, true)));
      }
      await tx.insert(memberEmails).values({ memberId, email: req.email, kind: "login", isPrimary: true });
    }
    await tx
      .update(accessRequests)
      .set({ status: "approved", linkedMemberId: memberId, decidedBy: actorId, decidedAt: new Date() })
      .where(eq(accessRequests.id, requestId));
    await audit(tx, {
      actorId,
      action: "access_request.approve",
      tableName: "access_requests",
      rowId: requestId,
      oldValue: { status: "pending" },
      newValue: { status: "approved", memberId, mode: input.mode, email: req.email },
    });
    // commits with the approval; a rolled-back approval sends nothing
    await queueEmailIn(tx, {
      to: req.email,
      ...composeApprovalEmail({ siteName: branding.siteName, baseUrl: baseUrl(), firstName, primaryColor: branding.primaryColor }),
    });
    return { ok: true, message: "Approved" } as const;
  });
  if (result.ok) await sendQueued(1);
  return result;
}

export async function denyRequest(actorId: string, requestId: string): Promise<ActionResult> {
  return getDb().transaction(async (tx) => {
    const [req] = await tx
      .update(accessRequests)
      .set({ status: "denied", decidedBy: actorId, decidedAt: new Date() })
      .where(and(eq(accessRequests.id, requestId), eq(accessRequests.status, "pending")))
      .returning();
    if (!req) return { ok: false, error: "Request is no longer pending" } as const;
    await audit(tx, {
      actorId,
      action: "access_request.deny",
      tableName: "access_requests",
      rowId: requestId,
      oldValue: { status: "pending" },
      newValue: { status: "denied", email: req.email },
    });
    return { ok: true, message: "Denied" } as const;
  });
}

