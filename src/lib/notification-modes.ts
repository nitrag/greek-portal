/** Email and push use the same three modes, chosen separately (`notification_prefs.mode` / `push_mode`). */
export const NOTIFICATION_MODES = ["participating", "all", "off"] as const;
export type NotificationMode = (typeof NOTIFICATION_MODES)[number];
export const DEFAULT_NOTIFICATION_MODE: NotificationMode = "participating";

export const NOTIFICATION_OPTIONS: { value: NotificationMode; label: string; hint: string }[] = [
  { value: "participating", label: "My Activity", hint: "Only discussions you are participating in, or @mentions." },
  { value: "all", label: "All", hint: "Discussions, Calendar, Photos, everything." },
  { value: "off", label: "None", hint: "" },
];

export const parseMode = (v: unknown): NotificationMode =>
  (NOTIFICATION_MODES as readonly string[]).includes(String(v)) ? (v as NotificationMode) : DEFAULT_NOTIFICATION_MODE;

export const NOTIFICATION_KINDS = [
  "mention",
  "mention_all",
  "reply", // a reply in a thread the member is subscribed to
  "watched_reply", // a reply in any other thread they can see ("All" only)
  "announcement",
  "new_thread",
  "photo_comment",
  "photo_upload",
  "event",
  "event_cancelled",
] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

/** Kinds every mode except "None" covers ("My Activity"). The rest are "All" only. */
const PARTICIPATING: ReadonlySet<NotificationKind> = new Set(["mention", "mention_all", "reply", "announcement", "photo_comment"]);

/** Whether `mode` (email or push) covers notifications of `kind`. */
export function modeAllows(mode: NotificationMode, kind: string): boolean {
  if (mode === "off") return false;
  if (mode === "all") return (NOTIFICATION_KINDS as readonly string[]).includes(kind);
  return PARTICIPATING.has(kind as NotificationKind);
}

/** "All"-only kinds create in-app notifications only for members whose email or push mode is "all". */
export const isAllOnlyKind = (kind: string) => !PARTICIPATING.has(kind as NotificationKind);

/** One notification per person per post: the strongest reason wins. */
export const KIND_RANK: Record<string, number> = { mention: 6, mention_all: 5, announcement: 4, new_thread: 3, reply: 2, watched_reply: 1 };
