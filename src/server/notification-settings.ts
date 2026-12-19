import { cache } from "react";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { orgSettings } from "@/db/schema";
import {
  NOTIFICATION_SETTINGS_KEY,
  notificationSettingsSchema,
  parseNotificationSettings,
  type NotificationSettings,
} from "@/lib/notification-settings";
import { audit } from "./audit";

export async function readNotificationSettings(): Promise<NotificationSettings> {
  const [row] = await getDb().select({ value: orgSettings.value }).from(orgSettings).where(eq(orgSettings.key, NOTIFICATION_SETTINGS_KEY)).limit(1);
  return parseNotificationSettings(row?.value);
}

/** One query per request. */
export const getNotificationSettings = cache(readNotificationSettings);

/** Officer-only (caller must have passed requireOfficer). Audited with old and new values. */
export async function setNotificationSettings(officer: { member: { id: string } }, input: unknown): Promise<NotificationSettings> {
  const next = notificationSettingsSchema.parse(input);
  await getDb().transaction(async (tx) => {
    const [row] = await tx.select({ value: orgSettings.value }).from(orgSettings).where(eq(orgSettings.key, NOTIFICATION_SETTINGS_KEY)).for("update");
    const before = parseNotificationSettings(row?.value);
    const now = new Date();
    await tx
      .insert(orgSettings)
      .values({ key: NOTIFICATION_SETTINGS_KEY, value: next, updatedAt: now, updatedBy: officer.member.id })
      .onConflictDoUpdate({ target: orgSettings.key, set: { value: next, updatedAt: now, updatedBy: officer.member.id } });
    await audit(tx, { actorId: officer.member.id, action: "settings.notifications", tableName: "org_settings", rowId: NOTIFICATION_SETTINGS_KEY, oldValue: before, newValue: next });
  });
  return next;
}
