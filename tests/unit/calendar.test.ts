import { describe, expect, it } from "vitest";
import { addDays, eventDayKeys, feedLinks, monthGrid, zonedToUtc, type CalendarEvent } from "@/lib/calendar";
import { googleCalendarUrl, outlookLiveUrl } from "@/lib/calendar-links";
import { buildCalendar, escapeText, foldLine, markdownToText } from "@/lib/ical";

const TZ = "America/New_York";
const base: CalendarEvent = {
  id: "11111111-1111-1111-1111-111111111111",
  uid: "11111111-1111-1111-1111-111111111111@greek",
  title: "Founders Day, dinner; RSVP",
  description: "**Join us** at the [house](https://example.com/h)",
  startsAt: new Date("2026-03-07T00:30:00Z"),
  endsAt: new Date("2026-03-07T03:00:00Z"),
  allDay: false,
  locationText: "100 Main St, Atlanta, GA",
  url: null,
  visibility: "all",
  sequence: 2,
  cancelledAt: null,
  updatedAt: new Date("2026-01-02T03:04:05Z"),
};

describe("ical", () => {
  it("escapes backslash, semicolon, comma and newlines", () => {
    expect(escapeText("a\\b;c,d\ne\r\nf")).toBe("a\\\\b\\;c\\,d\\ne\\nf");
  });

  it("folds at 75 octets, including multibyte characters, and unfolds back to the original", () => {
    const line = "SUMMARY:" + "é".repeat(80) + "😀".repeat(20) + "x".repeat(50);
    const parts = foldLine(line);
    expect(parts.length).toBeGreaterThan(2);
    for (const p of parts) expect(new TextEncoder().encode(p).length).toBeLessThanOrEqual(75);
    expect(parts.slice(1).every((p) => p.startsWith(" "))).toBe(true);
    expect(parts.map((p, i) => (i ? p.slice(1) : p)).join("")).toBe(line);
    expect(foldLine("short")).toEqual(["short"]);
  });

  it("builds a calendar with CRLF endings and required headers", () => {
    const ics = buildCalendar([base], { tz: TZ, baseUrl: "https://x.test/" });
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(ics.replace(/\r\n/g, "").includes("\n")).toBe(false);
    for (const h of ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "X-WR-CALNAME:Greek", "X-WR-TIMEZONE:America/New_York", "REFRESH-INTERVAL;VALUE=DURATION:PT1H", "X-PUBLISHED-TTL:PT1H"]) {
      expect(ics).toContain(h);
    }
    expect(ics).toContain("UID:11111111-1111-1111-1111-111111111111@greek");
    expect(ics).toContain("DTSTAMP:20260102T030405Z");
    expect(ics).toContain("SEQUENCE:2");
    expect(ics).toContain("DTSTART:20260307T003000Z");
    expect(ics).toContain("DTEND:20260307T030000Z");
    expect(ics).toContain("SUMMARY:Founders Day\\, dinner\\; RSVP");
    expect(ics).toContain("LOCATION:100 Main St\\, Atlanta\\, GA");
    expect(ics).toContain("URL:https://x.test/calendar/11111111-1111-1111-1111-111111111111");
    expect(ics).toContain("STATUS:CONFIRMED");
    expect(ics).toContain("DESCRIPTION:Join us at the house (https://example.com/h)");
  });

  it("all-day events use VALUE=DATE with an exclusive end", () => {
    const e = { ...base, allDay: true, startsAt: zonedToUtc("2026-12-30", "00:00", TZ), endsAt: zonedToUtc("2026-12-31", "00:00", TZ) };
    const ics = buildCalendar([e], { tz: TZ, baseUrl: "https://x.test" });
    expect(ics).toContain("DTSTART;VALUE=DATE:20261230");
    expect(ics).toContain("DTEND;VALUE=DATE:20270101");
  });

  it("marks cancelled events", () => {
    expect(buildCalendar([{ ...base, cancelledAt: new Date() }], { tz: TZ, baseUrl: "https://x.test" })).toContain("STATUS:CANCELLED");
  });

  it("strips markdown to text", () => {
    expect(markdownToText("# Title\n\n- **a**\n- b `c`")).toBe("Title\n\n- a\n- b c");
  });
});

describe("calendar helpers", () => {
  it("converts local wall time to UTC across DST", () => {
    expect(zonedToUtc("2026-01-15", "19:00", TZ).toISOString()).toBe("2026-01-16T00:00:00.000Z");
    expect(zonedToUtc("2026-07-15", "19:00", TZ).toISOString()).toBe("2026-07-15T23:00:00.000Z");
  });
  it("builds month grids and day spans", () => {
    const g = monthGrid("2026-12");
    expect(g[0][0]).toBe("2026-11-29");
    expect(g.at(-1)![6]).toBe("2027-01-02");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(eventDayKeys({ startsAt: zonedToUtc("2026-12-01", "22:00", TZ), endsAt: zonedToUtc("2026-12-02", "00:00", TZ), allDay: false }, TZ)).toEqual(["2026-12-01"]);
  });
  it("builds feed links", () => {
    const l = feedLinks("https://x.test/", "tok");
    expect(l.https).toBe("https://x.test/api/calendar/feed/tok.ics");
    expect(l.webcal).toBe("webcal://x.test/api/calendar/feed/tok.ics");
    expect(l.google).toBe("https://calendar.google.com/calendar/r?cid=" + encodeURIComponent(l.webcal));
  });
});

describe("add-to-calendar links", () => {
  it("builds a Google link with UTC dates", () => {
    const u = new URL(googleCalendarUrl(base, TZ, "https://x.test"));
    expect(u.origin + u.pathname).toBe("https://calendar.google.com/calendar/render");
    expect(u.searchParams.get("action")).toBe("TEMPLATE");
    expect(u.searchParams.get("text")).toBe(base.title);
    expect(u.searchParams.get("dates")).toBe("20260307T003000Z/20260307T030000Z");
    expect(u.searchParams.get("location")).toBe(base.locationText);
    expect(u.searchParams.get("details")).toContain("https://x.test/calendar/" + base.id);
  });
  it("uses YYYYMMDD with an exclusive end for all-day", () => {
    const e = { ...base, allDay: true, startsAt: zonedToUtc("2026-12-30", "00:00", TZ), endsAt: zonedToUtc("2026-12-30", "00:00", TZ) };
    expect(new URL(googleCalendarUrl(e, TZ, "https://x.test")).searchParams.get("dates")).toBe("20261230/20261231");
    const o = new URL(outlookLiveUrl(e, TZ, "https://x.test"));
    expect(o.searchParams.get("allday")).toBe("true");
    expect(o.searchParams.get("startdt")).toBe("2026-12-30");
    expect(o.searchParams.get("enddt")).toBe("2026-12-31");
  });
  it("builds an Outlook.com link", () => {
    const u = new URL(outlookLiveUrl(base, TZ, "https://x.test"));
    expect(u.origin + u.pathname).toBe("https://outlook.live.com/calendar/0/deeplink/compose");
    expect(u.searchParams.get("subject")).toBe(base.title);
    expect(u.searchParams.get("startdt")).toBe("2026-03-07T00:30:00Z");
    expect(u.searchParams.get("enddt")).toBe("2026-03-07T03:00:00Z");
    expect(u.searchParams.get("location")).toBe(base.locationText);
  });
});
