import { z } from "zod";
import { dayKey } from "./calendar";

/** `org_settings` row edited on /admin/settings/notifications. */
export const NOTIFICATION_SETTINGS_KEY = "notifications";
/** `org_settings` row the notify cron uses to send the morning summary once a day (not an admin setting). */
export const SUMMARY_STATE_KEY = "notification_summary";

export const FALLBACK_MIN = 5;
export const FALLBACK_MAX = 1440;

export const notificationSettingsSchema = z.object({
  emailFallbackMinutes: z.coerce
    .number({ error: "Enter a number of minutes." })
    .int("Enter a whole number of minutes.")
    .min(FALLBACK_MIN, `At least ${FALLBACK_MIN} minutes.`)
    .max(FALLBACK_MAX, `At most ${FALLBACK_MAX} minutes (24 hours).`),
});
export type NotificationSettings = z.infer<typeof notificationSettingsSchema>;

export const defaultNotificationSettings = (): NotificationSettings => ({ emailFallbackMinutes: 60 });

/** Stored jsonb to settings; missing or invalid values fall back to the defaults. */
export function parseNotificationSettings(raw: unknown): NotificationSettings {
  const r = notificationSettingsSchema.safeParse(raw);
  return r.success ? r.data : defaultNotificationSettings();
}

/** Morning summary for push users: the first notify run at or after this hour (app time zone). */
export const SUMMARY_HOUR = 9;

/** Whether the morning summary is due: local time is past 9am and it hasn't been sent today. */
export function summaryDue(now: Date, tz: string, lastDate: string | null): { due: boolean; today: string } {
  const today = dayKey(now, tz);
  const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", hourCycle: "h23" }).format(now));
  return { due: hour >= SUMMARY_HOUR && lastDate !== today, today };
}
