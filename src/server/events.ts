import { randomBytes, randomUUID } from "node:crypto";
import { and, asc, eq, gte, inArray, isNull, lt, lte, or, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { members, calendarFeedTokens, events, type EventRow } from "@/db/schema";
import { appTz, dayKey, isDateKey, isTimeKey, zonedToUtc, type CalendarEvent } from "@/lib/calendar";
import { audit } from "./audit";
import { isFeatureEnabled } from "./features";
import { createNotifications, notificationAudience } from "./notifications";

export type Caller = { memberId: string; isOfficer: boolean };
export type Officer = { member: { id: string } };

export class EventError extends Error {}

const visible = (c: Pick<Caller, "isOfficer">) => (c.isOfficer ? undefined : eq(events.visibility, "all"));

export function toCalendarEvent(r: EventRow): CalendarEvent {
  return {
    id: r.id,
    uid: r.uid,
    title: r.title,
    description: r.description,
    startsAt: r.startsAt,
    endsAt: r.endsAt,
    allDay: r.allDay,
    locationText: r.locationText,
    url: r.url,
    visibility: r.visibility === "officers" ? "officers" : "all",
    sequence: r.sequence,
    cancelledAt: r.cancelledAt,
    updatedAt: r.updatedAt,
  };
}

/** Events overlapping [from, to). */
export async function listEventsInRange(c: Caller, from: Date, to: Date): Promise<CalendarEvent[]> {
  const rows = await getDb()
    .select()
    .from(events)
    .where(and(lt(events.startsAt, to), gte(events.endsAt, from), visible(c)))
    .orderBy(asc(events.startsAt), asc(events.title));
  return rows.map(toCalendarEvent);
}

/** Events that have not finished before `from` (agenda). */
export async function listUpcomingEvents(c: Caller, from: Date, to: Date, limit = 200): Promise<CalendarEvent[]> {
  const rows = await getDb()
    .select()
    .from(events)
    .where(and(lt(events.startsAt, to), gte(events.endsAt, from), visible(c)))
    .orderBy(asc(events.startsAt), asc(events.title))
    .limit(limit);
  return rows.map(toCalendarEvent);
}

export type EventDetail = CalendarEvent & { createdByName: string; createdById: string; cancelledByName: string | null };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fullName = (a: { preferredName: string | null; firstName: string; lastName: string }) => `${a.preferredName || a.firstName} ${a.lastName}`.trim();

export async function getEvent(c: Caller, id: string): Promise<EventDetail | null> {
  if (!UUID_RE.test(id)) return null;
  const db = getDb();
  const [row] = await db
    .select()
    .from(events)
    .where(and(eq(events.id, id.toLowerCase()), visible(c)))
    .limit(1);
  if (!row) return null;
  const ids = [row.createdBy, row.cancelledBy].filter((x): x is string => !!x);
  const people = await db.select().from(members).where(inArray(members.id, ids));
  const name = (id: string | null) => {
    const p = people.find((x) => x.id === id);
    return p ? fullName(p) : null;
  };
  return { ...toCalendarEvent(row), createdById: row.createdBy, createdByName: name(row.createdBy) ?? "Unknown", cancelledByName: name(row.cancelledBy) };
}

/* ------------------------------ writes ------------------------------ */

const optionalText = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, `${label} must be at most ${max} characters`)
    .optional()
    .transform((s) => s || null);

const httpUrl = z
  .string()
  .trim()
  .max(2000, "Link is too long")
  .optional()
  .transform((s) => s || null)
  .refine((s) => {
    if (!s) return true;
    try {
      const u = new URL(s);
      return u.protocol === "http:" || u.protocol === "https:";
    } catch {
      return false;
    }
  }, "Link must be a web address starting with http:// or https://");

export const eventInputSchema = z
  .object({
    title: z.string().trim().min(1, "Title is required").max(200, "Title must be at most 200 characters"),
    description: z.string().max(10000, "Description must be at most 10000 characters").optional().default(""),
    allDay: z.boolean().default(false),
    startDate: z.string().refine(isDateKey, "Start date is required"),
    startTime: z.string().optional(),
    endDate: z.string().optional(),
    endTime: z.string().optional(),
    locationText: optionalText(300, "Location"),
    url: httpUrl,
    visibility: z.enum(["all", "officers"]).default("all"),
  })
  .superRefine((v, ctx) => {
    const bad = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
    if (v.endDate && !isDateKey(v.endDate)) bad("endDate", "End date is not valid");
    if (!v.allDay) {
      if (!v.startTime || !isTimeKey(v.startTime)) bad("startTime", "Start time is required");
      if (v.endTime && !isTimeKey(v.endTime)) bad("endTime", "End time is not valid");
    }
  });

export type EventInput = z.input<typeof eventInputSchema>;

/** Validate and turn form values into stored instants (interpreted in the app time zone). */
export function resolveEventTimes(raw: unknown, tz = appTz()) {
  const parsed = eventInputSchema.safeParse(raw);
  if (!parsed.success) throw new EventError(parsed.error.issues[0].message);
  const v = parsed.data;
  const endDate = v.endDate || v.startDate;
  let startsAt: Date;
  let endsAt: Date;
  if (v.allDay) {
    startsAt = zonedToUtc(v.startDate, "00:00", tz);
    endsAt = zonedToUtc(endDate, "00:00", tz);
  } else {
    startsAt = zonedToUtc(v.startDate, v.startTime!, tz);
    endsAt = v.endTime || v.endDate ? zonedToUtc(endDate, v.endTime || v.startTime!, tz) : startsAt;
  }
  if (endsAt.getTime() < startsAt.getTime()) throw new EventError("The end must not be before the start");
  return {
    title: v.title,
    description: v.description,
    allDay: v.allDay,
    startsAt,
    endsAt,
    locationText: v.locationText,
    url: v.url,
    visibility: v.visibility,
  };
}

const snapshot = (r: EventRow) => ({
  title: r.title,
  startsAt: r.startsAt,
  endsAt: r.endsAt,
  allDay: r.allDay,
  locationText: r.locationText,
  url: r.url,
  visibility: r.visibility,
  cancelledAt: r.cancelledAt,
  sequence: r.sequence,
});

export async function createEvent(officer: Officer, raw: unknown): Promise<string> {
  const v = resolveEventTimes(raw);
  const id = randomUUID();
  await getDb().transaction(async (tx) => {
    const [row] = await tx
      .insert(events)
      .values({ id, uid: `${id}@greek`, ...v, createdBy: officer.member.id, updatedBy: officer.member.id })
      .returning();
    await audit(tx, { actorId: officer.member.id, action: "event.create", tableName: "events", rowId: id, newValue: snapshot(row) });
  });
  await notifyEvent(officer.member.id, id, v.visibility, "event");
  return id;
}

/**
 * New or cancelled event: notify members whose email or push mode is "All" and who can see it (officer-only events
 * go to officers), never the officer who did it. Edits notify nobody. Best effort: never throws.
 */
async function notifyEvent(actorId: string, eventId: string, visibility: string, kind: "event" | "event_cancelled") {
  try {
    if (!(await isFeatureEnabled("calendar"))) return;
    const ids = await notificationAudience({ officersOnly: visibility === "officers", allModeOnly: true, exclude: [actorId] });
    await createNotifications(ids.map((memberId) => ({ memberId, kind, eventId, actorId })));
  } catch (e) {
    console.error("event notification failed", e);
  }
}

export async function updateEvent(officer: Officer, id: string, raw: unknown): Promise<void> {
  const v = resolveEventTimes(raw);
  await getDb().transaction(async (tx) => {
    const [before] = await tx.select().from(events).where(eq(events.id, id)).for("update");
    if (!before) throw new EventError("Event not found");
    const now = new Date();
    const [after] = await tx
      .update(events)
      .set({ ...v, sequence: before.sequence + 1, updatedAt: now, updatedBy: officer.member.id })
      .where(eq(events.id, id))
      .returning();
    await audit(tx, { actorId: officer.member.id, action: "event.update", tableName: "events", rowId: id, oldValue: snapshot(before), newValue: snapshot(after) });
  });
}

export async function cancelEvent(officer: Officer, id: string): Promise<void> {
  const cancelled = await getDb().transaction(async (tx) => {
    const [before] = await tx.select().from(events).where(eq(events.id, id)).for("update");
    if (!before) throw new EventError("Event not found");
    if (before.cancelledAt) return null;
    const now = new Date();
    const [after] = await tx
      .update(events)
      .set({ cancelledAt: now, cancelledBy: officer.member.id, sequence: before.sequence + 1, updatedAt: now, updatedBy: officer.member.id })
      .where(eq(events.id, id))
      .returning();
    await audit(tx, { actorId: officer.member.id, action: "event.cancel", tableName: "events", rowId: id, oldValue: snapshot(before), newValue: snapshot(after) });
    return after;
  });
  if (cancelled) await notifyEvent(officer.member.id, id, cancelled.visibility, "event_cancelled");
}

/* ------------------------------ feed tokens ------------------------------ */

const newToken = () => randomBytes(32).toString("base64url");

/** The member's feed token, created on first use. */
export async function getOrCreateFeedToken(memberId: string): Promise<string> {
  const db = getDb();
  await db.insert(calendarFeedTokens).values({ memberId, token: newToken() }).onConflictDoNothing({ target: calendarFeedTokens.memberId });
  const [row] = await db.select({ token: calendarFeedTokens.token }).from(calendarFeedTokens).where(eq(calendarFeedTokens.memberId, memberId)).limit(1);
  return row.token;
}

/** Replace the token; the old URL stops working immediately. */
export async function resetFeedToken(memberId: string): Promise<string> {
  const token = newToken();
  const db = getDb();
  await db.transaction(async (tx) => {
    await tx
      .insert(calendarFeedTokens)
      .values({ memberId, token })
      .onConflictDoUpdate({ target: calendarFeedTokens.memberId, set: { token, createdAt: new Date(), lastUsedAt: null } });
    await audit(tx, { actorId: memberId, action: "calendar.feed_reset", tableName: "calendar_feed_tokens", rowId: memberId });
  });
  return token;
}

const TOUCH_GAP_MS = 10 * 60_000;

/** Token to caller, only for an active member with a linked account. Updates last_used_at at most every 10 minutes. */
export async function resolveFeedToken(token: string): Promise<Caller | null> {
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) return null;
  const db = getDb();
  const [row] = await db
    .select({ memberId: members.id, role: members.role, tokenId: calendarFeedTokens.id })
    .from(calendarFeedTokens)
    .innerJoin(members, eq(members.id, calendarFeedTokens.memberId))
    .where(and(eq(calendarFeedTokens.token, token), eq(members.status, "active"), sql`${members.userId} is not null`))
    .limit(1);
  if (!row) return null;
  const cutoff = new Date(Date.now() - TOUCH_GAP_MS);
  await db
    .update(calendarFeedTokens)
    .set({ lastUsedAt: new Date() })
    .where(and(eq(calendarFeedTokens.id, row.tokenId), or(isNull(calendarFeedTokens.lastUsedAt), lte(calendarFeedTokens.lastUsedAt, cutoff))));
  return { memberId: row.memberId, isOfficer: row.role === "officer" };
}

/** Feed window: 6 months back through 18 months ahead. */
export function feedWindow(now = new Date()) {
  const from = new Date(now);
  from.setUTCMonth(from.getUTCMonth() - 6);
  const to = new Date(now);
  to.setUTCMonth(to.getUTCMonth() + 18);
  return { from, to };
}

export async function listFeedEvents(c: Caller, now = new Date()) {
  const { from, to } = feedWindow(now);
  return listEventsInRange(c, from, to);
}

/**
 * The next `days` days, for the weekly digest. All-day events store `endsAt` as midnight starting their last day, so
 * they are matched from the start of today (app time zone); timed events must not have ended yet.
 */
export async function listDigestEvents(c: Caller, now = new Date(), days = 14, max = 5, tz = appTz()) {
  const from = zonedToUtc(dayKey(now, tz), "00:00", tz);
  const to = new Date(now.getTime() + days * 24 * 3600_000);
  return (await listUpcomingEvents(c, from, to, 50))
    .filter((e) => !e.cancelledAt && (e.allDay || e.endsAt.getTime() >= now.getTime()))
    .slice(0, max);
}
