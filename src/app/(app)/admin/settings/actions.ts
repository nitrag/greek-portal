"use server";

import { revalidatePath } from "next/cache";
import { FEATURES } from "@/lib/features";
import { requireOfficer } from "@/server/authz";
import { brandingInputSchema } from "@/lib/branding";
import { confirmIcon, confirmLogo, createIconUploadSlots, createLogoUploadSlot, removeIcon, removeLogo, setBranding, type IconUploadSlots, type LogoUploadSlot } from "@/server/branding";
import { setFeatureFlags } from "@/server/features";
import { notificationSettingsSchema } from "@/lib/notification-settings";
import { setNotificationSettings } from "@/server/notification-settings";
import type { ActionResult } from "@/server/members";

export async function saveFeatureFlags(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const m = await requireOfficer();
  const flags = Object.fromEntries(FEATURES.map((f) => [f.key, formData.get(f.key) === "on"]));
  await setFeatureFlags(m, flags);
  revalidatePath("/", "layout");
  return { ok: true, message: "Settings saved" };
}

export async function saveNotificationSettings(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const m = await requireOfficer();
  const parsed = notificationSettingsSchema.safeParse({ emailFallbackMinutes: formData.get("emailFallbackMinutes") });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the value." };
  await setNotificationSettings(m, parsed.data);
  revalidatePath("/admin/settings/notifications");
  return { ok: true, message: "Settings saved" };
}

export async function saveBranding(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const m = await requireOfficer();
  const input = { siteName: formData.get("siteName"), primaryColor: formData.get("primaryColor"), accentColor: formData.get("accentColor") };
  const parsed = brandingInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the branding values." };
  await setBranding(m, parsed.data);
  revalidatePath("/", "layout");
  return { ok: true, message: "Branding saved" };
}

export async function startLogoUploadAction(contentType: string, size: number): Promise<{ ok: true; slot: LogoUploadSlot } | { ok: false; error: string }> {
  await requireOfficer();
  const r = await createLogoUploadSlot(String(contentType), Number(size));
  return "error" in r ? { ok: false, error: r.error } : { ok: true, slot: r };
}

export async function confirmLogoAction(key: string): Promise<{ ok: true; logoVersion: number } | { ok: false; error: string }> {
  const m = await requireOfficer();
  const r = await confirmLogo(m, String(key));
  if (r.ok) revalidatePath("/", "layout");
  return r;
}

export async function removeLogoAction(): Promise<{ ok: true }> {
  const m = await requireOfficer();
  await removeLogo(m);
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function startIconUploadAction(sizes: Record<string, number>): Promise<({ ok: true } & IconUploadSlots) | { ok: false; error: string }> {
  await requireOfficer();
  const r = await createIconUploadSlots(sizes ?? {});
  return "error" in r ? { ok: false, error: r.error } : { ok: true, ...r };
}

export async function confirmIconAction(keys: Record<string, string>): Promise<{ ok: true; version: number } | { ok: false; error: string }> {
  const m = await requireOfficer();
  const r = await confirmIcon(m, keys ?? {});
  if (r.ok) revalidatePath("/", "layout");
  return r;
}

export async function removeIconAction(): Promise<{ ok: true }> {
  const m = await requireOfficer();
  await removeIcon(m);
  revalidatePath("/", "layout");
  return { ok: true };
}
