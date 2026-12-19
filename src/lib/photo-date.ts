/**
 * Photo date helpers shared by browser and server. No imports: client-safe.
 *
 * Dates travel as "wall-clock" strings (`YYYY-MM-DDTHH:mm`, no zone): EXIF and filenames carry no
 * zone, so the server reads them as the portal's own time zone and displays them back the same way.
 */
export type PhotoDateSource = "exif" | "filename" | "modified" | "manual";

export type DateParts = { year: number; month: number; day: number; hour: number; minute: number; second: number; hasTime: boolean };

const pad = (n: number, w = 2) => String(n).padStart(w, "0");

function validDate(y: number, m: number, d: number): boolean {
  if (y < 1990 || y > new Date().getFullYear() + 1) return false;
  if (m < 1 || m > 12 || d < 1) return false;
  return d <= new Date(Date.UTC(y, m, 0)).getUTCDate();
}

// YYYY[-_.]MM[-_.]DD, not glued to other digits (so phone numbers and long ids do not match)
const DATE_RE = /(?<!\d)((?:19|20)\d{2})([-_.]?)(0[1-9]|1[0-2])\2(0[1-9]|[12]\d|3[01])(?!\d)/g;
const COMPACT_TIME = /^(?:[-_ T.]|at)*([01]\d|2[0-3])([0-5]\d)([0-5]\d)/i;
const CLOCK_TIME = /^[\s_T-]*(?:at\s+)?(\d{1,2})[.:](\d{2})(?:[.:](\d{2}))?\s*([AP]M)?/i;

/** Best-effort date (and time, when present) from a camera/phone/screenshot style filename. */
export function parseDateFromFilename(filename: string): DateParts | null {
  const name = filename.split(/[\\/]/).pop() ?? filename;
  DATE_RE.lastIndex = 0;
  for (let m = DATE_RE.exec(name); m; m = DATE_RE.exec(name)) {
    const [year, month, day] = [Number(m[1]), Number(m[3]), Number(m[4])];
    if (!validDate(year, month, day)) continue;
    const rest = name.slice(m.index + m[0].length);
    let hour = 0;
    let minute = 0;
    let second = 0;
    let hasTime = false;
    const clock = CLOCK_TIME.exec(rest);
    const compact = COMPACT_TIME.exec(rest);
    if (clock) {
      let h = Number(clock[1]);
      const ampm = clock[4]?.toUpperCase();
      if (ampm === "PM" && h < 12) h += 12;
      if (ampm === "AM" && h === 12) h = 0;
      if (h <= 23 && Number(clock[2]) <= 59 && Number(clock[3] ?? 0) <= 59) {
        [hour, minute, second, hasTime] = [h, Number(clock[2]), Number(clock[3] ?? 0), true];
      }
    } else if (compact) {
      [hour, minute, second, hasTime] = [Number(compact[1]), Number(compact[2]), Number(compact[3]), true];
    }
    return { year, month, day, hour, minute, second, hasTime };
  }
  return null;
}

/** `YYYY-MM-DDTHH:mm` for parts; filenames with no time of day get noon so zone shifts never change the day. */
export function partsToLocal(p: DateParts): string {
  return `${pad(p.year, 4)}-${pad(p.month)}-${pad(p.day)}T${p.hasTime ? `${pad(p.hour)}:${pad(p.minute)}` : "12:00"}`;
}

/** The browser-local wall clock of an instant as `YYYY-MM-DDTHH:mm` (what a datetime-local input shows). */
export function dateToLocal(d: Date): string {
  return `${pad(d.getFullYear(), 4)}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const LOCAL_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/;

/** Validate a wall-clock string. Returns it normalised to `YYYY-MM-DDTHH:mm:ss`, or null. */
export function normalizeLocalDateTime(s: string): string | null {
  const m = LOCAL_RE.exec(String(s).trim());
  if (!m) return null;
  const [y, mo, d, h, mi, sec] = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6] ?? 0)];
  if (y < 1900 || y > new Date().getFullYear() + 1) return null;
  if (mo < 1 || mo > 12 || d < 1 || d > new Date(Date.UTC(y, mo, 0)).getUTCDate()) return null;
  if (h > 23 || mi > 59 || sec > 59) return null;
  return `${pad(y, 4)}-${pad(mo)}-${pad(d)}T${pad(h)}:${pad(mi)}:${pad(sec)}`;
}

export const DATE_SOURCE_LABEL: Record<PhotoDateSource, string> = {
  exif: "From photo (EXIF)",
  filename: "From filename",
  modified: "From file modified date",
  manual: "Set by hand",
};
