import { and, asc, eq, ilike, inArray, notExists, or, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { accessRequests, members, memberEmails } from "@/db/schema";
import { audit } from "./audit";
import { composeApprovalEmail } from "./access-email";
import { getBranding } from "./branding";
import { queueEmailIn, sendQueued } from "./email";
import { baseUrl } from "./notify-render";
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

export async function searchMembersForLink(q: string) {
  const term = q.trim();
  if (!term) return [];
  const pat = `%${term.replace(/[\\%_]/g, (m) => "\\" + m)}%`;
  const db = getDb();
  const emailHits = db.select({ id: memberEmails.memberId }).from(memberEmails).where(ilike(memberEmails.email, pat));
  const rows = await db
    .select()
    .from(members)
    .where(or(ilike(sql`${members.firstName} || ' ' || ${members.lastName}`, pat), inArray(members.id, emailHits)))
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
      firstName = target.firstName;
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
      await tx.insert(memberEmails).values({ memberId, email: req.email, kind: "login", isPrimary: input.mode === "create" });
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

