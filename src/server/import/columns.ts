import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

/**
 * Canonical CSV format. A file using exactly these snake_case headers needs no column mapping;
 * a file with different headers supplies a map of canonical field -> header name in that file.
 */
export const CANONICAL_FIELDS = [
  "external_id",
  "member_number",
  "national_number",
  "status",
  "salutation",
  "first_name",
  "middle_name",
  "last_name",
  "preferred_name",
  "joined_on",
  "graduated_on",
  "birthdate",
  "street",
  "city",
  "state",
  "postal_code",
  "country",
  "phone",
  "work_phone",
  "mobile",
  "email",
  "work_email",
  "alternate_email",
] as const;

export type CanonicalField = (typeof CANONICAL_FIELDS)[number];

/** Only these must be present (and non-empty on every row). */
export const REQUIRED_FIELDS: readonly CanonicalField[] = ["first_name", "last_name"];

/** canonical field -> header name used in the user's file. Unmapped fields use the canonical name. */
export type ColumnMap = Partial<Record<CanonicalField, string>>;

export const DEFAULT_COLUMNS_PATH = "config/import-columns.json";

/** Validate an already-parsed JSON value as a column map. Throws an Error with a clear message. */
export function validateColumnMap(raw: unknown, source = "column mapping"): ColumnMap {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error(`${source}: expected a JSON object of canonical field -> header name`);
  }
  const known = new Set<string>(CANONICAL_FIELDS);
  const map: ColumnMap = {};
  const unknown: string[] = [];
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!known.has(k)) {
      unknown.push(k);
      continue;
    }
    if (typeof v !== "string" || v.trim() === "") {
      throw new Error(`${source}: "${k}" must map to a non-empty header name`);
    }
    map[k as CanonicalField] = v.trim();
  }
  if (unknown.length) {
    throw new Error(
      `${source}: unknown field(s) ${unknown.map((u) => `"${u}"`).join(", ")}. Valid fields: ${CANONICAL_FIELDS.join(", ")}`,
    );
  }
  return map;
}

/**
 * Load a column map from `file`, else `$IMPORT_COLUMNS_PATH`, else `config/import-columns.json` (relative to the cwd).
 * An explicit file must exist; the default file is optional (no file = canonical headers).
 */
export function loadColumnMap(file?: string): ColumnMap {
  const explicit = file !== undefined;
  const name = file ?? process.env.IMPORT_COLUMNS_PATH ?? DEFAULT_COLUMNS_PATH;
  const p = path.resolve(process.cwd(), name);
  if (!existsSync(p)) {
    if (explicit) throw new Error(`Column mapping file not found: ${file}`);
    return {};
  }
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(p, "utf8"));
  } catch {
    throw new Error(`${name} is not valid JSON`);
  }
  return validateColumnMap(raw, name);
}

export type ResolvedColumns = {
  /** canonical field -> actual header present in the file (absent fields are omitted) */
  headers: Partial<Record<CanonicalField, string>>;
  /** Human-readable problems: missing required columns, mapped headers not found in the file. */
  errors: string[];
};

/** Match canonical fields to the headers actually present in the file. */
export function resolveColumns(fileHeaders: string[], map: ColumnMap = {}): ResolvedColumns {
  const present = new Set(fileHeaders);
  const headers: ResolvedColumns["headers"] = {};
  const errors: string[] = [];
  for (const field of CANONICAL_FIELDS) {
    const wanted = map[field] ?? field;
    if (present.has(wanted)) {
      headers[field] = wanted;
    } else if (REQUIRED_FIELDS.includes(field)) {
      errors.push(
        wanted === field
          ? `Required column "${field}" not found`
          : `Required column "${field}" (mapped to "${wanted}") not found`,
      );
    } else if (map[field] !== undefined) {
      errors.push(`Column "${field}" is mapped to "${wanted}", which is not in the file`);
    }
  }
  return { headers, errors };
}
