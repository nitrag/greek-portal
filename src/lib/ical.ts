/** RFC 5545 builder. Pure: no I/O, no clock (callers pass `tz`). */
import { DEFAULT_SITE_NAME } from "./branding";
import { addDays, dayKey, type CalendarEvent } from "./calendar";

/** Best-effort markdown to plain text for calendar descriptions. */
export function markdownToText(md: string): string {
  return md
    .replace(/\r\n?/g, "\n")
    .replace(/```[^\n]*\n?/g, "")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, t: string, u: string) => (t === u ? u : `${t} (${u})`))
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s{0,3}>\s?/gm, "")
    .replace(/^(\s*)[-*+]\s+/gm, "$1- ")
    .replace(/(\*\*|__)(.*?)\1/g, "$2")
    .replace(/(\*|_)(.*?)\1/g, "$2")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Escape a TEXT value: backslash, semicolon, comma, newline. */
export function escapeText(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r\n|\r|\n/g, "\\n");
}

const enc = new TextEncoder();

/** Fold a content line at 75 octets (continuations start with one space), never splitting a UTF-8 character. */
export function foldLine(line: string): string[] {
  if (enc.encode(line).length <= 75) return [line];
  const out: string[] = [];
  let cur = "";
  let curBytes = 0;
  let limit = 75;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (curBytes + n > limit) {
      out.push(out.length ? " " + cur : cur);
      cur = "";
      curBytes = 0;
      limit = 74; // the leading space counts
    }
    cur += ch;
    curBytes += n;
  }
  out.push(out.length ? " " + cur : cur);
  return out;
}

const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");

export type IcalOptions = { tz: string; baseUrl: string; name?: string };

function vevent(e: CalendarEvent, o: IcalOptions): string[] {
  const base = o.baseUrl.replace(/\/$/, "");
  const lines = [`UID:${e.uid}`, `DTSTAMP:${stamp(e.updatedAt)}`, `SEQUENCE:${e.sequence}`];
  if (e.allDay) {
    lines.push(`DTSTART;VALUE=DATE:${dayKey(e.startsAt, o.tz).replace(/-/g, "")}`);
    lines.push(`DTEND;VALUE=DATE:${addDays(dayKey(e.endsAt, o.tz), 1).replace(/-/g, "")}`);
  } else {
    lines.push(`DTSTART:${stamp(e.startsAt)}`, `DTEND:${stamp(e.endsAt)}`);
  }
  lines.push(`SUMMARY:${escapeText(e.title)}`);
  const desc = [markdownToText(e.description), e.url ? `Link: ${e.url}` : ""].filter(Boolean).join("\n\n");
  if (desc) lines.push(`DESCRIPTION:${escapeText(desc)}`);
  if (e.locationText) lines.push(`LOCATION:${escapeText(e.locationText)}`);
  lines.push(`URL:${base}/calendar/${e.id}`);
  lines.push(`STATUS:${e.cancelledAt ? "CANCELLED" : "CONFIRMED"}`);
  return ["BEGIN:VEVENT", ...lines, "END:VEVENT"];
}

/** A complete VCALENDAR (CRLF line endings, folded). */
export function buildCalendar(events: CalendarEvent[], o: IcalOptions): string {
  const head = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Greek//Calendar//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeText(o.name ?? DEFAULT_SITE_NAME)}`,
    `X-WR-TIMEZONE:${o.tz}`,
    "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
    "X-PUBLISHED-TTL:PT1H",
  ];
  const all = [...head, ...events.flatMap((e) => vevent(e, o)), "END:VCALENDAR"];
  return all.flatMap(foldLine).join("\r\n") + "\r\n";
}
