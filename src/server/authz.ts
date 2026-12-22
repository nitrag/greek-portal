import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { and, desc, eq, isNull } from "drizzle-orm";
import { getDb } from "@/db";
import { accessRequests, members, memberEmails, type MemberRow } from "@/db/schema";
import { auth } from "@/lib/auth";
import { audit } from "./audit";
import { touchLastSeen } from "./last-seen";

export type AuthUser = { id: string; email: string; name: string };

export type MemberState =
  | { state: "anonymous" }
  | { state: "member"; user: AuthUser; member: MemberRow }
  | { state: "pending"; user: AuthUser; denied: boolean };

export const getSession = cache(async () => {
  return auth.api.getSession({ headers: await headers() });
});

/**
 * Work out whether the signed-in user is an approved member.
 * Auto-links by verified email to an active member record, else ensures a pending request.
 */
export const resolveMember = cache(async (): Promise<MemberState> => {
  const session = await getSession();
  if (!session) return { state: "anonymous" };
  const u = session.user;
  const user: AuthUser = { id: u.id, email: u.email.toLowerCase(), name: u.name };
  const db = getDb();

  // 1. already linked
  const [linked] = await db.select().from(members).where(eq(members.userId, user.id)).limit(1);
  if (linked?.status === "active") {
    touchLastSeen(linked);
    return { state: "member", user, member: linked };
  }

  // 2. auto-link by email (active members with no account yet)
  if (!linked) {
    const [match] = await db
      .select({ a: members })
      .from(memberEmails)
      .innerJoin(members, eq(members.id, memberEmails.memberId))
      .where(
        and(eq(memberEmails.email, user.email), eq(members.status, "active"), isNull(members.userId)),
      )
      .limit(1);
    if (match) {
      const linkedMember = await db.transaction(async (tx) => {
        const [row] = await tx
          .update(members)
          .set({ userId: user.id, updatedBy: match.a.id, lastSeenAt: new Date() }) // the member linked themselves; first sign-in
          .where(and(eq(members.id, match.a.id), isNull(members.userId)))
          .returning();
        if (!row) return null;
        await audit(tx, {
          via: "system",
          action: "members.auto_link",
          tableName: "members",
          rowId: row.id,
          newValue: { userId: user.id, email: user.email },
        });
        return row;
      });
      if (linkedMember) return { state: "member", user, member: linkedMember };
      // lost the race to a parallel first-page request that linked this same user: use its link
      const [raced] = await db.select().from(members).where(eq(members.userId, user.id)).limit(1);
      if (raced?.status === "active") {
        touchLastSeen(raced);
        return { state: "member", user, member: raced };
      }
    }
  }

  // 3. pending request
  const [latest] = await db
    .select()
    .from(accessRequests)
    .where(eq(accessRequests.userId, user.id))
    .orderBy(desc(accessRequests.createdAt))
    .limit(1);
  if (latest?.status === "denied") return { state: "pending", user, denied: true };
  if (!latest || latest.status === "approved") {
    // approved earlier but no longer linked/active: queue a fresh request
    await db.insert(accessRequests).values({
      userId: user.id,
      email: user.email,
      name: user.name?.trim() || user.email,
    }).onConflictDoNothing(); // access_requests_one_pending: a parallel request already queued one
  }
  return { state: "pending", user, denied: false };
});

export async function requireMember() {
  const m = await resolveMember();
  if (m.state === "anonymous") redirect("/login");
  if (m.state === "pending") redirect("/pending");
  return m;
}

export function isOfficer(m: { member: Pick<MemberRow, "role" | "status"> }) {
  return m.member.role === "officer" && m.member.status === "active";
}

export async function requireOfficer() {
  const m = await requireMember();
  if (!isOfficer(m)) redirect("/");
  return m;
}

