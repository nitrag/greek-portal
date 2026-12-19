export const NOTIFICATION_MODES = ["instant", "weekly_digest", "mentions_only", "off"] as const;
export type NotificationMode = (typeof NOTIFICATION_MODES)[number];
export const DEFAULT_NOTIFICATION_MODE: NotificationMode = "weekly_digest";

export const NOTIFICATION_OPTIONS: { value: NotificationMode; label: string; hint: string }[] = [
  { value: "instant", label: "All activity", hint: "An email for every reply, mention, photo comment and announcement as it happens." },
  {
    value: "weekly_digest",
    label: "Weekly summary",
    hint: "Mentions, photo comments and announcements right away, plus one weekly email summarising new threads and active discussions.",
  },
  { value: "mentions_only", label: "Mentions and announcements", hint: "Only mentions, photo comments and announcements, right away." },
  { value: "off", label: "None", hint: "No email notifications." },
];
