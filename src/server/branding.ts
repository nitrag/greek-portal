import { randomUUID } from "node:crypto";
import { cache } from "react";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { orgSettings } from "@/db/schema";
import {
  BRANDING_SETTING_KEY,
  ICON_MAX_BYTES,
  ICON_SIZES,
  LOGO_MAX_BYTES,
  LOGO_TYPES,
  brandingInputSchema,
  defaultBranding,
  iconKeyFor,
  iconKeyUuid,
  isLogoKey,
  logoKeyFor,
  parseBranding,
  type Branding,
  type BrandingIcon,
  type IconSize,
  type LogoContentType,
} from "@/lib/branding";
import { audit } from "./audit";
import { deleteObject, headObjectSize, presignPut } from "./storage";

type Officer = { member: { id: string } };

/** One query per request. Missing row, bad values or an unreachable database fall back to the defaults. */
export const getBranding = cache(async (): Promise<Branding> => {
  try {
    const [row] = await getDb().select({ value: orgSettings.value }).from(orgSettings).where(eq(orgSettings.key, BRANDING_SETTING_KEY)).limit(1);
    return parseBranding(row?.value);
  } catch {
    return defaultBranding();
  }
});

/** Read-modify-write the branding row under a row lock, auditing old and new values. */
async function mutate(officer: Officer, action: string, change: (before: Branding) => Branding): Promise<{ before: Branding; after: Branding }> {
  return getDb().transaction(async (tx) => {
    // make sure the row exists so FOR UPDATE has something to lock
    await tx.insert(orgSettings).values({ key: BRANDING_SETTING_KEY, value: defaultBranding() }).onConflictDoNothing({ target: orgSettings.key });
    const [row] = await tx.select({ value: orgSettings.value }).from(orgSettings).where(eq(orgSettings.key, BRANDING_SETTING_KEY)).for("update");
    const before = parseBranding(row?.value);
    const after = change(before);
    await tx
      .update(orgSettings)
      .set({ value: after, updatedAt: new Date(), updatedBy: officer.member.id })
      .where(eq(orgSettings.key, BRANDING_SETTING_KEY));
    await audit(tx, { actorId: officer.member.id, action, tableName: "org_settings", rowId: BRANDING_SETTING_KEY, oldValue: before, newValue: after });
    return { before, after };
  });
}

/** Officer-only (caller must have passed requireOfficer). Throws a ZodError on invalid input. */
export async function setBranding(officer: Officer, input: unknown): Promise<Branding> {
  const v = brandingInputSchema.parse(input);
  return (await mutate(officer, "settings.branding", (b) => ({ ...b, ...v }))).after;
}

export type LogoUploadSlot = { key: string; url: string; headers: Record<string, string> };

/** Presigned PUT for a new logo (PNG, JPEG or WebP, up to 2 MB). */
export async function createLogoUploadSlot(contentType: string, size: number): Promise<LogoUploadSlot | { error: string }> {
  if (!(contentType in LOGO_TYPES)) return { error: "Use a PNG, JPEG or WebP image." };
  if (!Number.isFinite(size) || size <= 0) return { error: "The file is empty." };
  if (size > LOGO_MAX_BYTES) return { error: "The logo is larger than 2 MB." };
  const type = contentType as LogoContentType;
  const key = logoKeyFor(randomUUID(), type);
  return { key, url: await presignPut(key, type, Math.floor(size)), headers: { "Content-Type": type } };
}

/** After the browser PUT: verify the object exists, then switch to it and delete the previous logo. */
export async function confirmLogo(officer: Officer, key: string): Promise<{ ok: true; logoVersion: number } | { ok: false; error: string }> {
  if (!isLogoKey(key)) return { ok: false, error: "Invalid logo." };
  const size = await headObjectSize(key);
  if (size === null) return { ok: false, error: "The logo did not finish uploading. Try again." };
  if (size > LOGO_MAX_BYTES) {
    await deleteObject(key).catch(() => {});
    return { ok: false, error: "The logo is larger than 2 MB." };
  }
  const { before, after } = await mutate(officer, "settings.logo_set", (b) => ({ ...b, logoKey: key, logoVersion: Date.now() }));
  if (before.logoKey && before.logoKey !== key) await deleteObject(before.logoKey).catch(() => {});
  return { ok: true, logoVersion: after.logoVersion };
}

export async function removeLogo(officer: Officer): Promise<void> {
  const { before } = await mutate(officer, "settings.logo_remove", (b) => ({ ...b, logoKey: null, logoVersion: Date.now() }));
  if (before.logoKey) await deleteObject(before.logoKey).catch(() => {});
}

export type IconUploadSlots = { slots: Record<IconSize, { key: string; url: string; headers: Record<string, string> }> };

/** Presigned PUTs for a new icon set: one opaque PNG per size, all under one uuid. */
export async function createIconUploadSlots(sizes: Record<string, unknown>): Promise<IconUploadSlots | { error: string }> {
  const uuid = randomUUID();
  const slots = {} as IconUploadSlots["slots"];
  for (const size of ICON_SIZES) {
    const n = Number(sizes?.[size]);
    if (!Number.isFinite(n) || n <= 0) return { error: "The icon is empty." };
    if (n > ICON_MAX_BYTES) return { error: "The icon is too large." };
    const key = iconKeyFor(uuid, size);
    slots[size] = { key, url: await presignPut(key, "image/png", Math.floor(n)), headers: { "Content-Type": "image/png" } };
  }
  return { slots };
}

const iconObjects = (i: BrandingIcon | null) => (i ? ICON_SIZES.map((s) => i.keys[s]) : []);

/** After the browser PUTs: verify all four objects exist and belong together, switch to them, delete the previous set. */
export async function confirmIcon(officer: Officer, keys: Record<string, unknown>): Promise<{ ok: true; version: number } | { ok: false; error: string }> {
  const set = {} as Record<IconSize, string>;
  let uuid: string | null = null;
  for (const size of ICON_SIZES) {
    const k = keys?.[size];
    const u = typeof k === "string" ? iconKeyUuid(k, size) : null;
    if (!u || (uuid && u !== uuid)) return { ok: false, error: "Invalid icon." };
    uuid = u;
    set[size] = k as string;
  }
  const all = Object.values(set);
  const fail = async (error: string) => {
    await Promise.all(all.map((k) => deleteObject(k).catch(() => {})));
    return { ok: false as const, error };
  };
  for (const k of all) {
    const size = await headObjectSize(k);
    if (size === null) return fail("The icon did not finish uploading. Try again.");
    if (size > ICON_MAX_BYTES) return fail("The icon is too large.");
  }
  const { before, after } = await mutate(officer, "settings.icon_set", (b) => ({ ...b, icon: { version: Date.now(), keys: set } }));
  await Promise.all(iconObjects(before.icon).filter((k) => !all.includes(k)).map((k) => deleteObject(k).catch(() => {})));
  return { ok: true, version: after.icon!.version };
}

export async function removeIcon(officer: Officer): Promise<void> {
  const { before } = await mutate(officer, "settings.icon_remove", (b) => ({ ...b, icon: null }));
  await Promise.all(iconObjects(before.icon).map((k) => deleteObject(k).catch(() => {})));
}
