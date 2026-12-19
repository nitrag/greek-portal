/**
 * Recreate the isolated end-to-end test database: `<POSTGRES_DB>_test` on the same server.
 * Drops + creates it, runs the drizzle migrations, seeds channels, adds three fake people.
 * Never prints connection details. Run: npm run test:db:reset
 * `--empty` stops after the migrations (no seed, no people): the first-run setup state.
 */
import { Client, Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { localDatabaseUrl } from "@/db/url";
import { seedBase } from "./seed-lib";

export const TEST_PEOPLE = {
  officer: "officer@example.test",
  member: "member@example.test",
  inactive: "inactive@example.test",
  alumni: "alumni@example.test",
};

/**
 * Test DB URL: always `<POSTGRES_DB>_test` on the LOCAL docker server (POSTGRES_*), never DB_DSN,
 * so running the e2e suite can't drop or recreate a database on a remote server.
 */
export function testDatabaseUrl(): { url: string; name: string; adminUrl: string } {
  const u = new URL(localDatabaseUrl());
  const base = decodeURIComponent(u.pathname.slice(1));
  const name = base.endsWith("_test") ? base : `${base}_test`;
  const test = new URL(u);
  test.pathname = "/" + encodeURIComponent(name);
  const admin = new URL(u);
  admin.pathname = "/postgres";
  return { url: test.toString(), name, adminUrl: admin.toString() };
}

const quote = (id: string) => `"${id.replace(/"/g, '""')}"`;

async function recreate(name: string, adminUrl: string, fallbackUrl: string) {
  const attempt = async (url: string) => {
    const c = new Client({ connectionString: url });
    await c.connect();
    try {
      await c.query(`DROP DATABASE IF EXISTS ${quote(name)} WITH (FORCE)`);
      await c.query(`CREATE DATABASE ${quote(name)}`);
    } finally {
      await c.end();
    }
  };
  try {
    await attempt(adminUrl);
  } catch {
    await attempt(fallbackUrl); // maintenance db unavailable: connect via the base db
  }
}

export async function resetTestDb(opts: { empty?: boolean } = {}) {
  const { url, name, adminUrl } = testDatabaseUrl();
  // Fallback connection (if the "postgres" maintenance db is off-limits): the base db.
  const baseUrl = new URL(url);
  baseUrl.pathname = "/" + encodeURIComponent(name.replace(/_test$/, ""));
  await recreate(name, adminUrl, baseUrl.toString());

  // Everything below runs against the test db only.
  process.env.DB_DSN = url;
  const { getDb, closeDb } = await import("@/db");
  const { members, memberEmails } = await import("@/db/schema");
  const db = getDb();
  const pool = new Pool({ connectionString: url, max: 1 });
  await migrate(drizzle(pool), { migrationsFolder: "drizzle" });
  await pool.end();
  if (opts.empty) {
    // first-run state: migrated schema only, no seed, no people (the setup flow creates everything)
    await closeDb();
    return name;
  }
  await seedBase(db);
  const people = [
    { email: TEST_PEOPLE.officer, firstName: "Olivia", lastName: "Officer", role: "officer", title: "President", status: "active", joinedOn: "2001-09-01" },
    { email: TEST_PEOPLE.member, firstName: "Max", lastName: "Member", role: "member", title: null, status: "active", joinedOn: "2005-09-01" },
    { email: TEST_PEOPLE.alumni, firstName: "Alma", lastName: "Alumni", role: "alumni", title: null, status: "active", joinedOn: "1995-09-01" },
    { email: TEST_PEOPLE.inactive, firstName: "Ivy", lastName: "Inactive", role: "member", title: null, status: "inactive", joinedOn: "1999-09-01" },
  ];
  for (const p of people) {
    const [row] = await db
      .insert(members)
      .values({ street: "100 Test Street", city: "Atlanta", state: "GA", postalCode: "30303", country: "USA", firstName: p.firstName, lastName: p.lastName, role: p.role, title: p.title, status: p.status, joinedOn: p.joinedOn, mapNoticeSeenAt: new Date() })
      .returning({ id: members.id });
    await db.insert(memberEmails).values({ memberId: row.id, email: p.email, kind: "personal", isPrimary: true });
  }
  // fake geocoder: deterministic coordinates, no network
  const { runGeocoding } = await import("@/server/geocode");
  const { fakeGeocoder } = await import("@/server/geocode/fake");
  await runGeocoding(1000, fakeGeocoder);
  await closeDb();
  return name;
}

if (process.argv[1]?.endsWith("test-db.ts")) {
  const empty = process.argv.includes("--empty");
  resetTestDb({ empty })
    .then((n) => console.log(`test database "${n}" reset (${empty ? "migrated, empty" : "migrated, seeded, 4 fake people"})`))
    .catch((e) => {
      console.error(e instanceof Error ? e.message : "test db reset failed");
      process.exit(1);
    });
}
