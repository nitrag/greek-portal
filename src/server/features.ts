import { cache } from "react";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { orgSettings } from "@/db/schema";
import { FEATURES, FEATURES_SETTING_KEY, parseFeatureFlags, type FeatureFlags, type FeatureKey } from "@/lib/features";
import { audit } from "./audit";

/** One query per request. Missing row or keys mean enabled. */
export const getFeatureFlags = cache(async (): Promise<FeatureFlags> => readFeatureFlags());

export async function readFeatureFlags(): Promise<FeatureFlags> {
  const [row] = await getDb().select({ value: orgSettings.value }).from(orgSettings).where(eq(orgSettings.key, FEATURES_SETTING_KEY)).limit(1);
  return parseFeatureFlags(row?.value);
}

export async function isFeatureEnabled(key: FeatureKey): Promise<boolean> {
  return (await getFeatureFlags())[key];
}

/** Page/route guard: disabled feature looks like a missing page. */
export async function requireFeature(key: FeatureKey): Promise<void> {
  if (!(await isFeatureEnabled(key))) notFound();
}

const flagsSchema = z.object(Object.fromEntries(FEATURES.map((f) => [f.key, z.boolean()])) as Record<FeatureKey, z.ZodBoolean>).strict();

/** Officer-only (caller must have passed requireOfficer). Audited with old and new values. */
export async function setFeatureFlags(officer: { member: { id: string } }, flags: unknown): Promise<FeatureFlags> {
  const next = flagsSchema.parse(flags);
  const db = getDb();
  await db.transaction(async (tx) => {
    const [row] = await tx.select({ value: orgSettings.value }).from(orgSettings).where(eq(orgSettings.key, FEATURES_SETTING_KEY)).for("update");
    const before = parseFeatureFlags(row?.value);
    const now = new Date();
    await tx
      .insert(orgSettings)
      .values({ key: FEATURES_SETTING_KEY, value: next, updatedAt: now, updatedBy: officer.member.id })
      .onConflictDoUpdate({ target: orgSettings.key, set: { value: next, updatedAt: now, updatedBy: officer.member.id } });
    await audit(tx, { actorId: officer.member.id, action: "settings.features", tableName: "org_settings", rowId: FEATURES_SETTING_KEY, oldValue: before, newValue: next });
  });
  return next;
}
