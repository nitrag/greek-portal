const tz = () => process.env.APP_TIMEZONE || "America/New_York";

/** Pass "local" to format in the runtime's own zone (the browser's, in a client component). */
export type Zone = string | "local";
const intlZone = (z: Zone) => (z === "local" ? undefined : z);

/** Club-time date and time with the zone, e.g. "Dec 18, 2026, 3:04 PM EST". `timeZone` "local" = the runtime's zone. */
export function formatDateTime(d: Date, timeZone: Zone = tz(), withZone = true) {
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: intlZone(timeZone), ...(withZone ? { timeZoneName: "short" } : {}) }).format(d);
}

/** Club-time date only, e.g. "Dec 18, 2026". */
export function formatDate(d: Date, timeZone: Zone = tz()) {
  return new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: intlZone(timeZone) }).format(d);
}

/** Short zone name ("EST", "EDT") for `zone` at instant `d`. */
export function zoneAbbr(d: Date, zone: string = tz()) {
  return new Intl.DateTimeFormat("en-US", { timeZone: zone, timeZoneName: "short" }).formatToParts(d).find((p) => p.type === "timeZoneName")?.value ?? "";
}

/** "3h ago"; past a week, the date (in `timeZone`, default club time; "local" = the runtime's zone). */
export function timeAgo(d: Date, now = new Date(), timeZone: Zone = tz()) {
  const s = Math.max(0, Math.floor((now.getTime() - d.getTime()) / 1000));
  if (s < 60) return "just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const days = Math.floor(h / 24);
  if (days < 7) return `${days}d ago`;
  return formatDate(d, timeZone);
}

/** Stored values stay lowercase; these are the display labels (Capital Case). */
export const MEMBER_STATUSES = ["active", "inactive", "deceased"] as const;
export const MEMBER_ROLES = ["member", "officer", "alumni"] as const;
export type MemberStatus = (typeof MEMBER_STATUSES)[number];
export type MemberRole = (typeof MEMBER_ROLES)[number];

const capital = (v: string | null | undefined) => {
  const t = (v ?? "").trim();
  return t ? t.charAt(0).toUpperCase() + t.slice(1).toLowerCase() : "";
};

export const labelForStatus = (status: string | null | undefined) => capital(status);
export const labelForRole = (role: string | null | undefined) => capital(role);
