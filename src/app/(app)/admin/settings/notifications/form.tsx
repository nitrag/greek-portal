"use client";

import { useActionState } from "react";
import { FormMessage, SubmitButton } from "@/components/form-bits";
import { FALLBACK_MAX, FALLBACK_MIN } from "@/lib/notification-settings";
import { saveNotificationSettings } from "../actions";

export function NotificationSettingsForm({ emailFallbackMinutes }: { emailFallbackMinutes: number }) {
  const [state, action] = useActionState(saveNotificationSettings, null);
  return (
    <form action={action} className="card space-y-4">
      <div>
        <label htmlFor="emailFallbackMinutes" className="label">
          Email members about unread push notifications after
        </label>
        <div className="flex items-center gap-2">
          <input
            id="emailFallbackMinutes"
            name="emailFallbackMinutes"
            type="number"
            min={FALLBACK_MIN}
            max={FALLBACK_MAX}
            step={1}
            defaultValue={emailFallbackMinutes}
            className="input w-28"
            aria-describedby="emailFallbackMinutes-hint"
          />
          <span className="text-sm text-gray-600">minutes</span>
        </div>
        <p id="emailFallbackMinutes-hint" className="mt-1 text-xs text-gray-500">
          Between {FALLBACK_MIN} minutes and 24 hours. Default 60. Opening the item in the app cancels the email.
        </p>
      </div>
      <div className="flex items-center gap-3">
        <SubmitButton>Save settings</SubmitButton>
        <FormMessage state={state} />
      </div>
    </form>
  );
}
