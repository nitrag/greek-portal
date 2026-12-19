/** Pure calendar helpers: time zone math, month grids, formatting. No server imports. */

export const appTz = () => process.env.APP_TIMEZONE || "America/New_York";

export type CalendarEvent = {
  id: string;
  uid: string;
  title: string;
  description: string;
  startsAt: Date;
  endsAt: Date;
  allDay: boolean;
  locationText: string | null;
  url: string | null;
  visibility: "all" | "officers";
  sequence: number;
  cancelledAt: Date | null;
  updatedAt: Date;
};

const pad = (n: number, w = 2) => String(n).padStart(w, "0");

function partsIn(d: Date, tz: string) {
  const f = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
  const o: Record<string, number> = {};
  for (const p of f.formatToParts(d)) if (p.type !== "literal") o[p.type] = Number(p.value);
  return o as { year: number; month: number; day: number; hour: number; minute: number; second: number };
}

/** `YYYY-MM-DD` of an instant in `tz`. */
export function dayKey(d: Date, tz: string): string {
  const p = partsIn(d, tz);
  return `${pad(p.year, 4)}-${pad(p.month)}-${pad(p.day)}`;
}

/** `HH:mm` of an instant in `tz`. */
export function timeKey(d: Date, tz: string): string {
  const p = partsIn(d, tz);
  return `${pad(p.hour)}:${pad(p.minute)}`;
}

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
export const isDateKey = (s: string) => {
  const m = DATE_RE.exec(s);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
};
export const isTimeKey = (s: string) => TIME_RE.test(s);

/** Add whole days to a `YYYY-MM-DD` key (calendar arithmetic, no zones involved). */
export function addDays(key: string, n: number): string {
  const [y, m, d] = key.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return `${pad(t.getUTCFullYear(), 4)}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** The instant at which wall-clock `date` + `time` occurs in `tz` (DST-safe; gap times move forward). */
export function zonedToUtc(date: string, time: string, tz: string): Date {
  const [y, mo, d] = date.split("-").map(Number);
  const [h, mi] = time.split(":").map(Number);
  const wall = Date.UTC(y, mo - 1, d, h, mi);
  let guess = wall;
  for (let i = 0; i < 3; i++) {
    const p = partsIn(new Date(guess), tz);
    const seen = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    const diff = wall - seen;
    if (diff === 0) break;
    guess += diff;
  }
  return new Date(guess);
}

/** Dates (in `tz`) an event touches, first to last. A timed event ending exactly at midnight does not touch the next day. */
export function eventDayKeys(e: Pick<CalendarEvent, "startsAt" | "endsAt" | "allDay">, tz: string): string[] {
  const first = dayKey(e.startsAt, tz);
  const endMs = e.allDay || e.endsAt.getTime() === e.startsAt.getTime() ? e.endsAt : new Date(e.endsAt.getTime() - 1);
  const last = dayKey(endMs, tz);
  const out = [first];
  for (let k = first, n = 0; k < last && n < 400; n++) {
    k = addDays(k, 1);
    out.push(k);
  }
  return out;
}

export const MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;
export const monthOf = (key: string) => key.slice(0, 7);
export function addMonths(ym: string, n: number): string {
  const [y, m] = ym.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${pad(t.getUTCFullYear(), 4)}-${pad(t.getUTCMonth() + 1)}`;
}

/** Weeks (Sunday first) covering a month, as `YYYY-MM-DD` keys. */
export function monthGrid(ym: string): string[][] {
  const first = `${ym}-01`;
  const dow = new Date(`${first}T00:00:00Z`).getUTCDay();
  const start = addDays(first, -dow);
  const nextFirst = `${addMonths(ym, 1)}-01`;
  const weeks: string[][] = [];
  for (let k = start; k < nextFirst; k = addDays(k, 7)) weeks.push(Array.from({ length: 7 }, (_, i) => addDays(k, i)));
  return weeks;
}

const keyDate = (key: string) => new Date(`${key}T12:00:00Z`);
const fmtKey = (key: string, opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-US", { ...opts, timeZone: "UTC" }).format(keyDate(key));
export const monthLabel = (ym: string) => fmtKey(`${ym}-01`, { month: "long", year: "numeric" });
export const dayHeading = (key: string) => fmtKey(key, { weekday: "long", month: "long", day: "numeric" });
export const dayShort = (key: string) => fmtKey(key, { weekday: "short", month: "short", day: "numeric" });

function timeLabel(d: Date, tz: string, withZone = false) {
  const s = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: tz, ...(withZone ? { timeZoneName: "short" } : {}) }).format(d);
  return s;
}

/** "9:00 AM" style time for a chip ("9:00 AM EST" with `withZone`, for an agenda row); "All day" for all-day events. */
export const eventTimeLabel = (e: Pick<CalendarEvent, "startsAt" | "allDay">, tz: string, withZone = false) => (e.allDay ? "All day" : timeLabel(e.startsAt, tz, withZone));

/** Full human-readable date/time range. */
export function formatEventWhen(e: Pick<CalendarEvent, "startsAt" | "endsAt" | "allDay">, tz: string): string {
  const s = dayKey(e.startsAt, tz);
  if (e.allDay) {
    const l = dayKey(e.endsAt, tz);
    const long = (k: string) => fmtKey(k, { weekday: "short", month: "short", day: "numeric", year: "numeric" });
    return l === s ? `${long(s)} · All day` : `${long(s)} – ${long(l)} · All day`;
  }
  const e1 = dayKey(e.endsAt, tz);
  const long = (k: string) => fmtKey(k, { weekday: "short", month: "short", day: "numeric", year: "numeric" });
  if (e.endsAt.getTime() === e.startsAt.getTime()) return `${long(s)} · ${timeLabel(e.startsAt, tz, true)}`;
  if (e1 === s) return `${long(s)} · ${timeLabel(e.startsAt, tz)} – ${timeLabel(e.endsAt, tz, true)}`;
  return `${long(s)}, ${timeLabel(e.startsAt, tz)} – ${long(e1)}, ${timeLabel(e.endsAt, tz, true)}`;
}

export function slugify(s: string): string {
  const slug = s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return slug || "event";
}

export function mapsSearchUrl(location: string) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(location)}`;
}

/** URLs the subscribe panel offers for one feed token. `base` is BETTER_AUTH_URL. */
export function feedLinks(base: string, token: string) {
  const https = `${base.replace(/\/$/, "")}/api/calendar/feed/${token}.ics`;
  const webcal = https.replace(/^https?:/, "webcal:");
  return { https, webcal, google: `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}` };
}
