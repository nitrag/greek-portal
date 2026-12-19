import { and, asc, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, type Tx } from "@/db";
import { DEFAULT_NOTIFICATION_MODE, NOTIFICATION_MODES, parseMode, type NotificationMode } from "@/lib/notification-modes";
import { members, memberEmails, notificationPrefs, type MemberRow } from "@/db/schema";
import { bioLength, normalizeBio, validateBio } from "@/lib/bio";
import { normalizeSocial, type SocialPlatform } from "@/lib/social";
import { MEMBER_ROLES, MEMBER_STATUSES } from "@/lib/format";
import { audit } from "./audit";

/* ---------- shared helpers ---------- */

export function isLastOfficerError(e: unknown): boolean {
  let cur: unknown = e;
  for (let i = 0; i < 4 && cur; i++) {
    if (cur instanceof Error && cur.message.includes("LAST_OFFICER")) return true;
    cur = (cur as { cause?: unknown }).cause;
  }
  return false;
}

export const LAST_OFFICER_MESSAGE =
  "You cannot demote or deactivate the last active officer. Promote another officer first.";

const blank = z
  .string()
  .trim()
  .transform((s) => (s === "" ? null : s));
const optDate = blank.refine((v) => v === null || /^\d{4}-\d{2}-\d{2}$/.test(v), "Use YYYY-MM-DD");

const likeEscape = (s: string) => s.replace(/[\\%_]/g, (m) => "\\" + m);

/* ---------- officer: listing / search ---------- */

export type MemberListRow = MemberRow & { emails: string[]; updatedByName: string | null };

export function memberDisplayName(m: { preferredName: string | null; firstName: string; lastName: string }) {
  return `${m.preferredName?.trim() || m.firstName} ${m.lastName}`;
}

/** Display names for the given member ids (the "updated by" people). */
async function namesFor(ids: (string | null)[]): Promise<Map<string, string>> {
  const uniq = [...new Set(ids.filter((i): i is string => !!i))];
  if (!uniq.length) return new Map();
  const rows = await getDb().select().from(members).where(inArray(members.id, uniq));
  return new Map(rows.map((r) => [r.id, memberDisplayName(r)]));
}

export const MEMBER_SORTS = ["name", "last_visited", "last_updated"] as const;
export type MemberSort = (typeof MEMBER_SORTS)[number];

export async function listMembers(q: string, limit = 200, sort: MemberSort = "name"): Promise<MemberListRow[]> {
  const db = getDb();
  const term = q.trim();
  let where;
  if (term) {
    const pat = `%${likeEscape(term)}%`;
    const emailHits = db
      .select({ id: memberEmails.memberId })
      .from(memberEmails)
      .where(ilike(memberEmails.email, pat));
    where = or(
      ilike(sql`${members.firstName} || ' ' || ${members.lastName}`, pat),
      ilike(members.preferredName, pat),
      ilike(members.lastName, pat),
      inArray(members.id, emailHits),
    );
  }
  const rows = await db
    .select()
    .from(members)
    .where(where)
    .orderBy(...orderFor(sort))
    .limit(limit);
  return attachEmails(rows);
}

function orderFor(sort: MemberSort) {
  const byName = [asc(members.lastName), asc(members.firstName)];
  if (sort === "last_visited") return [sql`${members.lastSeenAt} desc nulls last`, ...byName];
  if (sort === "last_updated") return [desc(members.updatedAt), ...byName];
  return byName;
}

async function attachEmails(rows: MemberRow[]): Promise<MemberListRow[]> {
  if (!rows.length) return [];
  const emails = await getDb()
    .select()
    .from(memberEmails)
    .where(inArray(memberEmails.memberId, rows.map((r) => r.id)));
  const map = new Map<string, string[]>();
  for (const e of emails) map.set(e.memberId, [...(map.get(e.memberId) ?? []), e.email]);
  const names = await namesFor(rows.map((r) => r.updatedBy));
  return rows.map((r) => ({ ...r, emails: map.get(r.id) ?? [], updatedByName: (r.updatedBy && names.get(r.updatedBy)) || null }));
}

export async function getMemberWithEmails(id: string) {
  const [row] = await getDb().select().from(members).where(eq(members.id, id)).limit(1);
  if (!row) return null;
  const emails = await getDb()
    .select()
    .from(memberEmails)
    .where(eq(memberEmails.memberId, id))
    .orderBy(asc(memberEmails.email));
  const names = await namesFor([row.updatedBy]);
  const updatedBy = row.updatedBy ? { id: row.updatedBy, name: names.get(row.updatedBy) ?? "Unknown member" } : null;
  return { member: row, emails, updatedBy };
}

/* ---------- officer: edit ---------- */

const officerEditSchema = z.object({
  salutation: blank,
  firstName: z.string().trim().min(1, "First name is required"),
  middleName: blank,
  lastName: z.string().trim().min(1, "Last name is required"),
  preferredName: blank,
  joinedOn: optDate,
  graduatedOn: optDate,
  birthdate: optDate,
  street: blank,
  city: blank,
  state: blank,
  postalCode: blank,
  country: blank,
  phone: blank,
  workPhone: blank,
  mobile: blank,
  status: z.enum(MEMBER_STATUSES),
  role: z.enum(MEMBER_ROLES),
  title: blank,
});

export type ActionResult = { ok: true; message?: string } | { ok: false; error: string };

export async function officerUpdateMember(
  actorId: string,
  id: string,
  raw: Record<string, FormDataEntryValue>,
): Promise<ActionResult> {
  const parsed = officerEditSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const input = parsed.data;
  try {
    await getDb().transaction(async (tx) => {
      const [before] = await tx.select().from(members).where(eq(members.id, id)).for("update");
      if (!before) throw new Error("Member not found");
      const addressChanged = (["street", "city", "state", "postalCode", "country"] as const).some(
        (k) => (before[k] ?? null) !== input[k],
      );
      const [after] = await tx
        .update(members)
        .set({
          ...input,
          ...(addressChanged ? { lat: null, lng: null, geocodeStatus: "pending" } : {}),
          updatedBy: actorId,
        })
        .where(eq(members.id, id))
        .returning();
      const changed = Object.keys(input).filter(
        (k) => (before as Record<string, unknown>)[k] !== (after as Record<string, unknown>)[k],
      );
      if (changed.length) {
        await audit(tx, {
          actorId,
          action: "members.update",
          tableName: "members",
          rowId: id,
          oldValue: Object.fromEntries(changed.map((k) => [k, (before as Record<string, unknown>)[k]])),
          newValue: Object.fromEntries(changed.map((k) => [k, (after as Record<string, unknown>)[k]])),
        });
      }
    });
  } catch (e) {
    if (isLastOfficerError(e)) return { ok: false, error: LAST_OFFICER_MESSAGE };
    throw e;
  }
  return { ok: true, message: "Saved" };
}

/** An email change is a profile edit: record who did it (the DB trigger stamps updated_at). */
async function touchMember(tx: Tx, memberId: string, actorId: string) {
  await tx.update(members).set({ updatedBy: actorId }).where(eq(members.id, memberId));
}

export async function officerAddEmail(actorId: string, memberId: string, rawEmail: string, kind: string) {
  const parsed = z
    .object({ email: z.string().trim().toLowerCase().pipe(z.email()), kind: z.enum(["personal", "work", "alternate", "login"]) })
    .safeParse({ email: rawEmail, kind });
  if (!parsed.success) return { ok: false, error: "Enter a valid email" } as const;
  const { email } = parsed.data;
  return getDb().transaction(async (tx) => {
    const [existing] = await tx.select().from(memberEmails).where(eq(memberEmails.email, email));
    if (existing) {
      return {
        ok: false,
        error: existing.memberId === memberId ? "Email already on this record" : "Email belongs to another member record",
      } as const;
    }
    const [row] = await tx
      .insert(memberEmails)
      .values({ memberId, email, kind: parsed.data.kind })
      .returning();
    await touchMember(tx, memberId, actorId);
    await audit(tx, { actorId, action: "member_email.add", tableName: "member_emails", rowId: row.id, newValue: { memberId, email, kind } });
    return { ok: true } as const;
  });
}

export async function officerRemoveEmail(actorId: string, memberId: string, emailId: string) {
  await getDb().transaction(async (tx) => {
    const [row] = await tx
      .delete(memberEmails)
      .where(and(eq(memberEmails.id, emailId), eq(memberEmails.memberId, memberId)))
      .returning();
    if (row) {
      await touchMember(tx, memberId, actorId);
      await audit(tx, { actorId, action: "member_email.remove", tableName: "member_emails", rowId: row.id, oldValue: { memberId, email: row.email, kind: row.kind } });
    }
  });
}

/* ---------- member: own profile ---------- */

const bio = z.preprocess(
  (v) => (typeof v === "string" ? normalizeBio(v).trim() : ""),
  z
    .string()
    .superRefine((v, ctx) => {
      const err = validateBio(v);
      if (err) ctx.addIssue({ code: "custom", message: err });
    })
    .transform((v) => (v === "" ? null : v)),
);

/** A profile link: full URL or handle in, canonical https URL (or null) out. */
const social = (platform: SocialPlatform) =>
  z.preprocess((v) => (typeof v === "string" ? v : ""), z.string()).transform((v, ctx) => {
    const r = normalizeSocial(platform, v);
    if (!r.ok) {
      ctx.addIssue({ code: "custom", message: r.error });
      return z.NEVER;
    }
    return r.url;
  });

export const profileLinksShape = {
  bio,
  facebookUrl: social("facebook"),
  instagramUrl: social("instagram"),
  xUrl: social("x"),
  youtubeUrl: social("youtube"),
  linkedinUrl: social("linkedin"),
  websiteUrl: social("website"),
};

const bool = z.preprocess((v) => v === "on" || v === "true", z.boolean());

const profileSchema = z.object({
  preferredName: blank,
  phone: blank,
  mobile: blank,
  street: blank,
  city: blank,
  state: blank,
  postalCode: blank,
  country: blank,
  ...profileLinksShape,
  showOnMap: bool,
  showEmail: bool,
  showPhone: bool,
  showAddressText: bool,
  notificationMode: z.enum(NOTIFICATION_MODES),
  weeklyDigest: bool,
});

export type NotificationPrefs = { mode: NotificationMode; pushMode: NotificationMode; weeklyDigest: boolean };

/** Email mode, push mode and the Weekly Digest checkbox (defaults when the member never saved them). */
export async function getNotificationPrefs(memberId: string): Promise<NotificationPrefs> {
  const [row] = await getDb().select().from(notificationPrefs).where(eq(notificationPrefs.memberId, memberId));
  return {
    mode: parseMode(row?.mode ?? DEFAULT_NOTIFICATION_MODE),
    pushMode: parseMode(row?.pushMode ?? DEFAULT_NOTIFICATION_MODE),
    weeklyDigest: row?.weeklyDigest ?? true,
  };
}

/** Push mode, set from the push panel on the profile page. */
export async function setPushMode(memberId: string, raw: unknown): Promise<void> {
  const pushMode = z.enum(NOTIFICATION_MODES).parse(raw);
  await getDb()
    .insert(notificationPrefs)
    .values({ memberId, pushMode })
    .onConflictDoUpdate({ target: notificationPrefs.memberId, set: { pushMode } });
}

/** Members can only change the whitelisted fields below; role/title/status/user_id are never touched. */
export async function updateOwnProfile(
  memberId: string,
  raw: Record<string, FormDataEntryValue>,
): Promise<ActionResult> {
  const parsed = profileSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const { notificationMode, weeklyDigest, ...fields } = parsed.data;
  await getDb().transaction(async (tx) => {
    const [before] = await tx.select().from(members).where(eq(members.id, memberId)).for("update");
    const addressChanged = (["street", "city", "state", "postalCode", "country"] as const).some(
      (k) => (before[k] ?? null) !== fields[k],
    );
    const now = new Date();
    const [after] = await tx
      .update(members)
      .set({
        ...fields,
        ...(addressChanged ? { lat: null, lng: null, geocodeStatus: "pending" } : {}),
        memberEditedAt: now,
        updatedBy: memberId,
      })
      .where(eq(members.id, memberId))
      .returning();
    await tx
      .insert(notificationPrefs)
      .values({ memberId, mode: notificationMode, weeklyDigest })
      .onConflictDoUpdate({ target: notificationPrefs.memberId, set: { mode: notificationMode, weeklyDigest } });
    const changed = Object.keys(fields).filter(
      (k) => (before as Record<string, unknown>)[k] !== (after as Record<string, unknown>)[k],
    );
    // the bio can be long: audit its size, not its text
    const shown = (row: Record<string, unknown>, k: string) =>
      k === "bio" ? (row.bio ? `${bioLength(String(row.bio))} chars` : null) : row[k];
    await audit(tx, {
      actorId: memberId,
      action: "profile.update",
      tableName: "members",
      rowId: memberId,
      oldValue: Object.fromEntries(changed.map((k) => [k, shown(before as Record<string, unknown>, k)])),
      newValue: { ...Object.fromEntries(changed.map((k) => [k, shown(after as Record<string, unknown>, k)])), notificationMode, weeklyDigest },
    });
  });
  return { ok: true, message: "Profile saved" };
}

export async function dismissMapNotice(memberId: string) {
  await getDb().update(members).set({ mapNoticeSeenAt: new Date() }).where(eq(members.id, memberId));
}

/* ---------- member page (read-only, privacy flags applied) ---------- */

export type MemberPage = {
  id: string;
  name: string;
  lastName: string;
  classYear: number | null;
  isOfficer: boolean;
  title: string | null;
  status: string;
  role: string;
  /** Officers only (null for everyone else). */
  updated: { at: Date; by: { id: string; name: string } | null } | null;
  lastSeenAt: Date | null;
  place: string | null;
  bio: string | null;
  photoUpdatedAt: number | null;
  links: Partial<Record<SocialPlatform, string>>;
  email: string | null;
  phones: { label: string; value: string }[];
  address: string[] | null;
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * What one member may see of another. Contact details follow the person's privacy flags (officers
 * included); deceased/inactive records are visible to officers only. Null = answer 404.
 */
export async function getMemberPage(caller: { isOfficer: boolean }, id: string): Promise<MemberPage | null> {
  if (!UUID_RE.test(id)) return null;
  const db = getDb();
  const [a] = await db.select().from(members).where(eq(members.id, id)).limit(1);
  if (!a) return null;
  if (a.status !== "active" && !caller.isOfficer) return null;
  let email: string | null = null;
  if (a.showEmail) {
    const rows = await db.select().from(memberEmails).where(eq(memberEmails.memberId, id));
    const rank = (e: (typeof rows)[number]) => (e.isPrimary ? 0 : 2) + (e.kind === "personal" ? 0 : 1);
    email = rows.sort((x, y) => rank(x) - rank(y))[0]?.email ?? null;
  }
  const phones: { label: string; value: string }[] = [];
  if (a.showPhone) {
    for (const [label, value] of [["Phone", a.phone], ["Mobile", a.mobile], ["Work", a.workPhone]] as [string, string | null][]) {
      if (value?.trim()) phones.push({ label, value: value.trim() });
    }
  }
  const cityState = [a.city, a.state].filter(Boolean).join(", ");
  const address = a.showAddressText
    ? [a.street, [cityState, a.postalCode].filter(Boolean).join(" "), a.country].filter((l): l is string => Boolean(l?.trim()))
    : null;
  const links: MemberPage["links"] = {};
  const pairs: [SocialPlatform, string | null][] = [
    ["facebook", a.facebookUrl],
    ["instagram", a.instagramUrl],
    ["x", a.xUrl],
    ["youtube", a.youtubeUrl],
    ["linkedin", a.linkedinUrl],
    ["website", a.websiteUrl],
  ];
  for (const [k, v] of pairs) if (v) links[k] = v;
  return {
    id: a.id,
    name: a.preferredName?.trim() || a.firstName,
    lastName: a.lastName,
    classYear: a.joinedOn ? Number(a.joinedOn.slice(0, 4)) : null,
    isOfficer: a.role === "officer",
    title: a.title,
    status: a.status,
    role: a.role,
    lastSeenAt: caller.isOfficer ? a.lastSeenAt : null,
    updated: caller.isOfficer
      ? {
          at: a.updatedAt,
          by: a.updatedBy ? { id: a.updatedBy, name: (await namesFor([a.updatedBy])).get(a.updatedBy) ?? "Unknown member" } : null,
        }
      : null,
    place: cityState || null,
    bio: a.bio,
    photoUpdatedAt: a.photoKey && a.photoUpdatedAt ? a.photoUpdatedAt.getTime() : null,
    links,
    email,
    phones,
    address: address && address.length ? address : null,
  };
}
