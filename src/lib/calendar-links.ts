import { addDays, dayKey, type CalendarEvent } from "./calendar";
import { markdownToText } from "./ical";

type Linkable = Pick<CalendarEvent, "id" | "title" | "description" | "startsAt" | "endsAt" | "allDay" | "locationText" | "url">;

const utcStamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
const compactDate = (key: string) => key.replace(/-/g, "");

/** Plain-text details for "add to calendar" links: description plus the links back to the portal. */
export function eventDetails(e: Linkable, base: string): string {
  const parts = [markdownToText(e.description)];
  if (e.url) parts.push(`Link: ${e.url}`);
  parts.push(`Details: ${base.replace(/\/$/, "")}/calendar/${e.id}`);
  return parts.filter(Boolean).join("\n\n");
}

/** Google Calendar "create event" template link. All-day events use YYYYMMDD with an exclusive end date. */
export function googleCalendarUrl(e: Linkable, tz: string, base: string): string {
  let dates: string;
  if (e.allDay) {
    dates = `${compactDate(dayKey(e.startsAt, tz))}/${compactDate(addDays(dayKey(e.endsAt, tz), 1))}`;
  } else {
    dates = `${utcStamp(e.startsAt)}/${utcStamp(e.endsAt)}`;
  }
  const q = new URLSearchParams({ action: "TEMPLATE", text: e.title, dates, details: eventDetails(e, base) });
  if (e.locationText) q.set("location", e.locationText);
  return `https://calendar.google.com/calendar/render?${q.toString().replace(/\+/g, "%20")}`;
}

/** Outlook.com compose deep link. */
export function outlookLiveUrl(e: Linkable, tz: string, base: string): string {
  const q = new URLSearchParams({ path: "/calendar/action/compose", rru: "addevent", subject: e.title, body: eventDetails(e, base) });
  if (e.allDay) {
    q.set("startdt", dayKey(e.startsAt, tz));
    q.set("enddt", addDays(dayKey(e.endsAt, tz), 1));
    q.set("allday", "true");
  } else {
    q.set("startdt", e.startsAt.toISOString().replace(/\.\d{3}Z$/, "Z"));
    q.set("enddt", e.endsAt.toISOString().replace(/\.\d{3}Z$/, "Z"));
  }
  if (e.locationText) q.set("location", e.locationText);
  return `https://outlook.live.com/calendar/0/deeplink/compose?${q.toString().replace(/\+/g, "%20")}`;
}
