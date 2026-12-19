import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseCsv, parseCsvDate, statusFromText } from "@/server/import/parse";
import { resolveColumns, validateColumnMap } from "@/server/import/columns";
import { planImport, type ExistingMember } from "@/server/import/plan";

const sample = readFileSync("tests/fixtures/members-sample.csv", "utf8");
const NOW = new Date("2026-06-01");

describe("parseCsvDate", () => {
  it("pivots two-digit years around the current year", () => {
    expect(parseCsvDate("9/1/98", NOW)).toBe("1998-09-01");
    expect(parseCsvDate("1/15/05", NOW)).toBe("2005-01-15");
    expect(parseCsvDate("5/20/26", NOW)).toBe("2026-05-20");
    expect(parseCsvDate("5/20/27", NOW)).toBe("1927-05-20");
  });
  it("accepts ISO dates", () => {
    expect(parseCsvDate("2005-01-15", NOW)).toBe("2005-01-15");
  });
  it("rejects invalid dates", () => {
    expect(parseCsvDate("13/40/99", NOW)).toBeNull();
    expect(parseCsvDate("", NOW)).toBeNull();
  });
});

describe("parseCsv", () => {
  it("parses rows, emails and status", () => {
    const { rows, columnErrors } = parseCsv(sample, NOW);
    expect(columnErrors).toEqual([]);
    expect(rows).toHaveLength(6);
    expect(rows[1].fields.joinedOn).toBe("2005-01-15");
    expect(rows[1].fields.graduatedOn).toBe("2009-05-10");
    expect(rows[0].fields.memberNumber).toBe("B1001");
    expect(rows[0].fields.nationalNumber).toBe(1001);
    expect(rows[5].fields.status).toBe("inactive");
    expect(rows[5].fields.sourceStatus).toBe("Inactive");
    expect(rows[0].emails.map((e) => e.kind)).toEqual(["personal", "work"]);
    expect(rows[2].fields.status).toBe("deceased");
  });
});

describe("statusFromText", () => {
  it("maps free text to a status", () => {
    expect(statusFromText("Deceased Member")).toBe("deceased");
    expect(statusFromText("Inactive since 2020")).toBe("inactive");
    expect(statusFromText("Active")).toBe("active");
    expect(statusFromText(null)).toBe("active");
  });
});

describe("column mapping", () => {
  const custom = readFileSync("tests/fixtures/members-custom-columns.csv", "utf8");
  const map = validateColumnMap(JSON.parse(readFileSync("tests/fixtures/members-custom-columns.json", "utf8")));

  it("parses a file with custom headers through a mapping", () => {
    const { rows, errors, columnErrors } = parseCsv(custom, NOW, map);
    expect(columnErrors).toEqual([]);
    expect(errors).toEqual([]);
    expect(rows).toHaveLength(2);
    expect(rows[0].fields).toMatchObject({
      externalId: "X-100",
      firstName: "Riley",
      lastName: "Examplar",
      status: "inactive",
      sourceStatus: "Inactive since 2020",
      joinedOn: "2015-08-20",
      graduatedOn: "2019-05-15",
      postalCode: "30303",
    });
    expect(rows[0].emails.map((e) => e.email)).toEqual(["riley.examplar@example.com"]);
    expect(rows[1].fields.joinedOn).toBe("2012-08-20");
  });

  it("reports missing required columns without a mapping", () => {
    const { rows, columnErrors } = parseCsv(custom, NOW);
    expect(rows).toEqual([]);
    expect(columnErrors).toEqual(['Required column "first_name" not found', 'Required column "last_name" not found']);
  });

  it("reports mapped headers that are not in the file", () => {
    const r = resolveColumns(["first_name", "last_name"], { email: "Nope", first_name: "Gone" });
    expect(r.errors).toEqual([
      'Required column "first_name" (mapped to "Gone") not found',
      'Column "email" is mapped to "Nope", which is not in the file',
    ]);
  });

  it("rejects unknown fields and bad values in a mapping", () => {
    expect(() => validateColumnMap({ nickname: "Nick" })).toThrow(/unknown field.*"nickname"/);
    expect(() => validateColumnMap({ email: "" })).toThrow(/non-empty/);
    expect(() => validateColumnMap([])).toThrow(/JSON object/);
  });
});

describe("planImport", () => {
  const { rows } = parseCsv(sample, NOW);

  it("marks everything new against an empty db, flagging duplicates and conflicts", () => {
    const plan = planImport(rows, []);
    expect(plan.map((p) => p.action)).toEqual(["new", "new", "new", "new", "new", "duplicate"]);
    // row 5 has the same name + joined year as row 1? (different joined date: year matches)
    expect(plan[4].warnings.join()).toMatch(/Possible duplicate/);
  });

  it("matches by external id and email, and reports conflicts", () => {
    const base = (id: string, ext: string | null, emails: string[]): ExistingMember => ({
      id, memberEditedAt: null, status: "active", role: "member", externalId: ext, memberNumber: null, nationalNumber: null,
      sourceStatus: null, salutation: null, firstName: "X", middleName: null, lastName: "Y", preferredName: null, joinedOn: null,
      graduatedOn: null, birthdate: null, street: null, city: null, state: null, postalCode: null, country: null,
      phone: null, workPhone: null, mobile: null, emails: emails.map((email) => ({ email, isPrimary: false })),
    });
    const existing = [
      base("a", "003FAKE000000001AAA", []),
      base("b", null, ["dana.invented@example.com"]),
      base("c", "003FAKE000000009AAA", ["alex.testperson@example.com"]),
    ];
    const plan = planImport(rows, existing);
    expect(plan[0].action).toBe("conflict"); // id matches a, email owned by c
    expect(plan[3].action).toBe("update"); // matched by email
    expect(plan[3].memberId).toBe("b");
  });

  it("does not overwrite member-edited contact fields", () => {
    const existing: ExistingMember = {
      id: "a", memberEditedAt: new Date(), status: "active", role: "member", externalId: "003FAKE000000004AAA", memberNumber: null,
      nationalNumber: null, sourceStatus: null, salutation: null, firstName: "Dana", middleName: null,
      lastName: "Invented", preferredName: null, joinedOn: null, graduatedOn: null, birthdate: null, street: "My own street", city: null,
      state: null, postalCode: null, country: null, phone: null, workPhone: null, mobile: null, emails: [],
    };
    const plan = planImport(rows, [existing]).find((p) => p.memberId === "a")!;
    expect(plan.fields?.street).toBeUndefined();
  });
});

describe("graduated -> alumni role rule", () => {
  const { rows } = parseCsv(sample, NOW);
  const graduated = rows[0]; // has graduated_on
  const existing = (role: string): ExistingMember => ({
    id: "m1", memberEditedAt: null, status: "active", role, externalId: graduated.fields.externalId, memberNumber: null,
    nationalNumber: null, sourceStatus: null, salutation: null, firstName: "Alex", middleName: null, lastName: "Testperson",
    preferredName: null, joinedOn: null, graduatedOn: null, birthdate: null, street: null, city: null, state: null,
    postalCode: null, country: null, phone: null, workPhone: null, mobile: null, emails: [],
  });

  it("new graduated row becomes alumni", () => {
    const [p] = planImport([graduated], []);
    expect(p.action).toBe("new");
    expect(p.fields?.role).toBe("alumni");
    expect(p.roleChange).toEqual({ from: null, to: "alumni" });
  });
  it("new row without graduated_on keeps the default role", () => {
    const [p] = planImport([{ ...graduated, fields: { ...graduated.fields, graduatedOn: null } }], []);
    expect(p.fields?.role).toBeUndefined();
    expect(p.roleChange).toBeUndefined();
  });
  it("never marks an active officer deceased", () => {
    const dead = { ...graduated, fields: { ...graduated.fields, status: "deceased" as const, graduatedOn: null } };
    const [officer] = planImport([dead], [existing("officer")]);
    expect(officer.fields?.status).toBeUndefined();
    expect(officer.warnings.join()).toMatch(/active officer/);
    const [member] = planImport([dead], [existing("member")]);
    expect(member.fields?.status).toBe("deceased");
  });
  it("existing member + graduated -> alumni", () => {
    const [p] = planImport([graduated], [existing("member")]);
    expect(p.action).toBe("update");
    expect(p.fields?.role).toBe("alumni");
    expect(p.roleChange).toEqual({ from: "member", to: "alumni" });
  });
  it("officer stays officer, with a warning", () => {
    const [p] = planImport([graduated], [existing("officer")]);
    expect(p.fields?.role).toBeUndefined();
    expect(p.warnings).toContain("Graduated, kept as Officer");
  });
  it("alumni is not changed back when graduated_on is empty", () => {
    const [p] = planImport([{ ...graduated, fields: { ...graduated.fields, graduatedOn: null } }], [existing("alumni")]);
    expect(p.fields?.role).toBeUndefined();
  });
});
