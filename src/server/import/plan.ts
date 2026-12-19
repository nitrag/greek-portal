import type { CsvEmail, CsvFields, ParsedRow } from "./parse";

export type ExistingMember = {
  id: string;
  memberEditedAt: Date | null;
  status: string;
  role: string;
  emails: { email: string; isPrimary: boolean }[];
} & Omit<CsvFields, "status">;

export type PlanAction = "new" | "update" | "unchanged" | "conflict" | "duplicate";

export type PlanRow = {
  line: number;
  action: PlanAction;
  name: string;
  warnings: string[];
  /** For new: a possible duplicate (same name + joined year) exists. */
  possibleDuplicateOf?: string;
  memberId?: string;
  /** new: all fields. update: only changed fields. */
  fields?: Partial<CsvFields> & { role?: "alumni" };
  /** Set when the import changes the member's role (graduated -> alumni). `from` is null for new rows. */
  roleChange?: { from: string | null; to: "alumni" };
  /** Emails to insert (new or additional for update). */
  emails: CsvEmail[];
};

const MEMBER_EDITABLE = [
  "street",
  "city",
  "state",
  "postalCode",
  "country",
  "phone",
  "workPhone",
  "mobile",
] as const;

const norm = (s: string | null | undefined) => (s ?? "").trim().toLowerCase();
const joinedYear = (d: string | null) => (d ? d.slice(0, 4) : "");

/** Pure: decide what an import would do. No DB access. */
export function planImport(rows: ParsedRow[], existing: ExistingMember[]): PlanRow[] {
  const byExternal = new Map<string, ExistingMember>();
  const byEmail = new Map<string, ExistingMember>();
  const byNameYear = new Map<string, ExistingMember>();
  for (const a of existing) {
    if (a.externalId) byExternal.set(a.externalId, a);
    for (const e of a.emails) byEmail.set(e.email, a);
    byNameYear.set(`${norm(a.firstName)}|${norm(a.lastName)}|${joinedYear(a.joinedOn)}`, a);
  }

  const seenExternal = new Set<string>();
  const seenEmail = new Set<string>();
  const seenNameYear = new Set<string>();
  const out: PlanRow[] = [];

  for (const row of rows) {
    const f = row.fields;
    const name = `${f.firstName} ${f.lastName}`;
    const warnings: string[] = [];
    const base = { line: row.line, name, warnings, emails: [] as CsvEmail[] };

    // duplicates within the file
    const dupEmail = row.emails.find((e) => seenEmail.has(e.email));
    if ((f.externalId && seenExternal.has(f.externalId)) || dupEmail) {
      out.push({ ...base, action: "duplicate", warnings: ["Duplicate of an earlier row in this file (skipped)"] });
      continue;
    }
    if (f.externalId) seenExternal.add(f.externalId);
    row.emails.forEach((e) => seenEmail.add(e.email));

    // find match
    const idMatch = f.externalId ? byExternal.get(f.externalId) : undefined;
    const emailMatches = new Set(
      row.emails.map((e) => byEmail.get(e.email)).filter((a): a is ExistingMember => !!a),
    );
    let match = idMatch;
    if (!match && emailMatches.size === 1) match = [...emailMatches][0];

    const conflicting = [...emailMatches].filter((a) => a !== match);
    if (conflicting.length > 0 || (!idMatch && emailMatches.size > 1)) {
      out.push({
        ...base,
        action: "conflict",
        warnings: ["An email belongs to a different existing member record (skipped)"],
      });
      continue;
    }

    if (!match) {
      const key = `${norm(f.firstName)}|${norm(f.lastName)}|${joinedYear(f.joinedOn)}`;
      const dup = byNameYear.get(key);
      const dupInFile = seenNameYear.has(key);
      seenNameYear.add(key);
      const row2: PlanRow = { ...base, action: "new", fields: { ...f }, emails: row.emails };
      if (f.graduatedOn) {
        row2.fields = { ...f, role: "alumni" };
        row2.roleChange = { from: null, to: "alumni" };
      }
      if (dup || dupInFile) {
        row2.possibleDuplicateOf = dup?.id;
        warnings.push("Possible duplicate: same name and joined year as another record");
      }
      out.push(row2);
      continue;
    }

    // update existing
    const patch: Partial<CsvFields> = {};
    const edited = !!match.memberEditedAt;
    const setIfChanged = <K extends keyof CsvFields>(k: K, v: CsvFields[K] | null) => {
      if (v === null || v === undefined) return;
      if ((match as unknown as CsvFields)[k] !== v) patch[k] = v;
    };
    if (!match.externalId) setIfChanged("externalId", f.externalId);
    if (!edited) {
      for (const k of ["memberNumber", "nationalNumber", "sourceStatus", "salutation",
        "firstName", "middleName", "lastName", "preferredName", "joinedOn", "graduatedOn", "birthdate"] as const) {
        setIfChanged(k, f[k] as never);
      }
      for (const k of MEMBER_EDITABLE) setIfChanged(k, f[k]);
    } else {
      warnings.push("Member-edited profile: contact fields not overwritten");
    }
    if (f.status === "deceased" && match.status !== "deceased") {
      // An active officer is using the site, so the file is likely wrong (and the last one can't be removed at all):
      // leave it for an officer to change by hand.
      if (match.role === "officer" && match.status === "active") warnings.push("Marked deceased in the file, but is an active officer: status not changed");
      else patch.status = "deceased";
    }

    // graduated (per the file) -> alumni; officers keep their role, alumni are never moved back
    let roleChange: PlanRow["roleChange"];
    const patchFields: PlanRow["fields"] = patch;
    if (f.graduatedOn) {
      if (match.role === "member") {
        patchFields!.role = "alumni";
        roleChange = { from: "member", to: "alumni" };
      } else if (match.role === "officer") {
        warnings.push("Graduated, kept as Officer");
      }
    }

    const have = new Set(match.emails.map((e) => e.email));
    const hasPrimary = match.emails.some((e) => e.isPrimary);
    const newEmails = row.emails
      .filter((e) => !have.has(e.email))
      .map((e) => ({ ...e, isPrimary: e.isPrimary && !hasPrimary }));

    out.push({
      ...base,
      action: Object.keys(patchFields!).length || newEmails.length ? "update" : "unchanged",
      memberId: match.id,
      fields: patchFields,
      roleChange,
      emails: newEmails,
    });
  }
  return out;
}

export function summarize(plan: PlanRow[]) {
  const counts: Record<PlanAction, number> = { new: 0, update: 0, unchanged: 0, conflict: 0, duplicate: 0 };
  let warnings = 0;
  for (const r of plan) {
    counts[r.action]++;
    if (r.warnings.length) warnings++;
  }
  return { ...counts, warnings, total: plan.length };
}
