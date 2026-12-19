import { createHash, timingSafeEqual } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, type Db, type Tx } from "@/db";
import { members, memberEmails, orgSettings, user } from "@/db/schema";
import { BRANDING_SETTING_KEY, DEFAULT_SITE_NAME, defaultBranding } from "@/lib/branding";
import { seedBase } from "../../scripts/seed-lib";
import { audit } from "./audit";

/**
 * First-run setup is needed while the portal has no active officer AND no Better Auth users.
 * "No officers" is the key condition (nobody could administer the site); the extra "no users" check keeps
 * /setup closed on an existing deployment that merely lacks an officer (someone has already signed in, so
 * promote with `npm run import:csv -- --officers you@example.com` instead of exposing a public admin form).
 */
export async function probeNeedsSetup(db: Db | Tx): Promise<boolean> {
  const [officer] = await db
    .select({ id: members.id })
    .from(members)
    .where(and(eq(members.role, "officer"), eq(members.status, "active")))
    .limit(1);
  if (officer) return false;
  const [anyUser] = await db.select({ id: user.id }).from(user).limit(1);
  return !anyUser;
}

/** Wrap a probe so that `false` ("setup done") is remembered: setup never reverts. `true` is always re-checked. */
export function createSetupCheck(probe: () => Promise<boolean>) {
  let done = false;
  return {
    async needsSetup(): Promise<boolean> {
      if (done) return false;
      const needed = await probe();
      if (!needed) done = true;
      return needed;
    },
    reset() {
      done = false;
    },
  };
}

const check = createSetupCheck(() => probeNeedsSetup(getDb()));
export const needsSetup = () => check.needsSetup();

export const setupInputSchema = z.object({
  firstName: z.string().trim().min(1, "Enter a first name").max(100, "First name is too long"),
  lastName: z.string().trim().min(1, "Enter a last name").max(100, "Last name is too long"),
  email: z.string().trim().toLowerCase().max(254).pipe(z.email("Enter a valid email address")),
  siteName: z.string().trim().max(60, "Keep the site name to 60 characters or fewer").optional(),
});
export type SetupInput = z.infer<typeof setupInputSchema>;

/** Constant-time comparison of the submitted setup token against `SETUP_TOKEN`. Unset env = no token required. */
export function setupTokenOk(submitted: unknown, expected = process.env.SETUP_TOKEN): boolean {
  if (!expected) return true;
  const h = (v: string) => createHash("sha256").update(v).digest();
  return timingSafeEqual(h(typeof submitted === "string" ? submitted.trim() : ""), h(expected.trim()));
}

export class SetupClosedError extends Error {
  constructor() {
    super("Setup is already complete. Sign in instead.");
  }
}

/**
 * Create the first administrator in one transaction. An advisory lock serializes concurrent submissions and the
 * check is repeated under it, so only one can succeed. Also runs the idempotent default seeding.
 */
export async function createFirstAdmin(input: SetupInput): Promise<{ memberId: string }> {
  const memberId = await getDb().transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('greek:first-run-setup'))`);
    if (!(await probeNeedsSetup(tx))) throw new SetupClosedError();
    await seedBase(tx);

    const [m] = await tx
      .insert(members)
      .values({ firstName: input.firstName, lastName: input.lastName, role: "officer", status: "active" })
      .returning({ id: members.id });
    await tx.update(members).set({ updatedBy: m.id }).where(eq(members.id, m.id)); // they created themselves
    await tx.insert(memberEmails).values({ memberId: m.id, email: input.email, kind: "login", isPrimary: true });

    const siteName = input.siteName?.trim();
    if (siteName && siteName !== DEFAULT_SITE_NAME) {
      const value = { ...defaultBranding(), siteName };
      await tx
        .insert(orgSettings)
        .values({ key: BRANDING_SETTING_KEY, value, updatedBy: m.id })
        .onConflictDoUpdate({ target: orgSettings.key, set: { value, updatedAt: new Date(), updatedBy: m.id } });
      await audit(tx, { actorId: m.id, via: "system", action: "settings.branding", tableName: "org_settings", rowId: BRANDING_SETTING_KEY, newValue: value });
    }

    await audit(tx, { actorId: m.id, via: "system", action: "setup.create_admin", tableName: "members", rowId: m.id, newValue: { email: input.email, siteName: siteName || null } });
    return m.id;
  });
  return { memberId };
}
