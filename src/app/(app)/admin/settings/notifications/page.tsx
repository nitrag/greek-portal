import { requireOfficer } from "@/server/authz";
import { getNotificationSettings } from "@/server/notification-settings";
import { pushConfigured } from "@/server/push";
import { NotificationSettingsForm } from "./form";

export const metadata = { title: "Notification settings" };

export default async function NotificationSettingsPage() {
  await requireOfficer();
  const settings = await getNotificationSettings();
  return (
    <div className="space-y-4">
      <h2 className="font-semibold">Notifications</h2>
      <p className="-mt-2 text-sm text-gray-600">
        Members with push notifications on get a push first. If they haven&apos;t opened it after the delay below, they get an
        email (if their email settings allow it). Members without push get email on the next delivery run.
      </p>
      {!pushConfigured() && (
        <p className="rounded bg-gray-100 px-3 py-2 text-sm text-gray-700">
          Push isn&apos;t set up on this server (VAPID keys missing), so everyone gets email.
        </p>
      )}
      <NotificationSettingsForm emailFallbackMinutes={settings.emailFallbackMinutes} />
    </div>
  );
}
