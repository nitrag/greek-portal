import Papa from "papaparse";
import { resolveColumns, type CanonicalField, type ColumnMap } from "./columns";

export type EmailKind = "personal" | "work" | "alternate";

export type CsvEmail = { email: string; kind: EmailKind; isPrimary: boolean };

/** Member columns that the CSV can set. */
export type CsvFields = {
  externalId: string | null;
  memberNumber: string | null;
  nationalNumber: number | null;
  sourceStatus: string | null;
  salutation: string | null;
  firstName: string;
  middleName: string | null;
  lastName: string;
  preferredName: string | null;
  joinedOn: string | null;
  graduatedOn: string | null;
  birthdate: string | null;
  street: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  country: string | null;
  phone: string | null;
  workPhone: string | null;
  mobile: string | null;
  status: "active" | "inactive" | "deceased";
};

export type ParsedRow = {
  /** 1-based line number in the file (header is line 1). */
  line: number;
  fields: CsvFields;
  emails: CsvEmail[];
};

export type RowError = { line: number; message: string };

const clean = (v: unknown): string | null => {
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t === "" ? null : t;
};

/** Parse M/D/YY or M/D/YYYY (or ISO) to YYYY-MM-DD. Two-digit years above the current one are 19xx. */
export function parseCsvDate(input: string | null | undefined, now = new Date()): string | null {
  const s = clean(input ?? undefined);
  if (!s) return null;
  let y: number, m: number, d: number;
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(s);
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (us) {
    m = Number(us[1]);
    d = Number(us[2]);
    if (us[3].length === 2) {
      const yy = Number(us[3]);
      y = yy > now.getFullYear() % 100 ? 1900 + yy : 2000 + yy;
    } else y = Number(us[3]);
  } else if (iso) {
    y = Number(iso[1]);
    m = Number(iso[2]);
    d = Number(iso[3]);
  } else return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export function normalizeEmail(v: string | null | undefined): string | null {
  const t = clean(v ?? undefined)?.toLowerCase() ?? null;
  return t && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t) ? t : null;
}

export type ParseResult = {
  rows: ParsedRow[];
  /** Non-fatal, per-row problems (ignored invalid values). */
  errors: RowError[];
  /** Fatal, file-level problems: missing required columns, mapped headers not in the file. */
  columnErrors: string[];
};

/** "deceased" / "inactive" anywhere in the raw status text; everything else is active. */
export function statusFromText(raw: string | null): CsvFields["status"] {
  const t = raw?.toLowerCase() ?? "";
  if (t.includes("deceased")) return "deceased";
  if (t.includes("inactive")) return "inactive";
  return "active";
}

export function parseCsv(text: string, now = new Date(), columns: ColumnMap = {}): ParseResult {
  const result = Papa.parse<Record<string, string>>(text.replace(/^\uFEFF/, ""), {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: (h) => h.trim(),
  });
  const { headers, errors: columnErrors } = resolveColumns(result.meta.fields ?? [], columns);
  const rows: ParsedRow[] = [];
  const errors: RowError[] = [];
  if (columnErrors.length) return { rows, errors, columnErrors };

  result.data.forEach((r, i) => {
    const line = i + 2;
    const get = (f: CanonicalField) => {
      const h = headers[f];
      return h === undefined ? null : clean(r[h]);
    };
    const firstName = get("first_name");
    const lastName = get("last_name");
    if (!firstName || !lastName) {
      errors.push({ line, message: "Missing first or last name (row skipped)" });
      return;
    }
    const date = (f: CanonicalField) => {
      const raw = get(f);
      const d = parseCsvDate(raw, now);
      if (raw && !d) errors.push({ line, message: `Ignored invalid ${f} date "${raw}"` });
      return d;
    };
    const nn = get("national_number");
    if (nn && !/^\d+$/.test(nn)) errors.push({ line, message: "Ignored non-numeric national_number" });
    const sourceStatus = get("status");

    const emails: CsvEmail[] = [];
    const add = (f: CanonicalField, kind: EmailKind, isPrimary: boolean) => {
      const raw = get(f);
      const e = normalizeEmail(raw);
      if (e && !emails.some((x) => x.email === e)) emails.push({ email: e, kind, isPrimary });
      else if (raw && !e) errors.push({ line, message: `Ignored invalid ${kind} email` });
    };
    add("email", "personal", true);
    add("work_email", "work", false);
    add("alternate_email", "alternate", false);

    rows.push({
      line,
      emails,
      fields: {
        externalId: get("external_id"),
        memberNumber: get("member_number"),
        nationalNumber: nn && /^\d+$/.test(nn) ? Number(nn) : null,
        sourceStatus,
        salutation: get("salutation"),
        firstName,
        middleName: get("middle_name"),
        lastName,
        preferredName: get("preferred_name"),
        joinedOn: date("joined_on"),
        graduatedOn: date("graduated_on"),
        birthdate: date("birthdate"),
        street: get("street"),
        city: get("city"),
        state: get("state"),
        postalCode: get("postal_code"),
        country: get("country"),
        phone: get("phone"),
        workPhone: get("work_phone"),
        mobile: get("mobile"),
        status: statusFromText(sourceStatus),
      },
    });
  });
  return { rows, errors, columnErrors };
}
