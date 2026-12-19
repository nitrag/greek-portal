/** Officer-switchable features. Adding a future feature = one entry here (default: enabled). */
export const FEATURES = [
  { key: "map", label: "Member map", description: "The member map page, its data, and the “Show me on the member map” profile option. Address geocoding pauses while it is off." },
  { key: "gallery", label: "Photo gallery", description: "The photo gallery, uploads, photo comments, photo links in the weekly digest, and photo-comment notifications." },
  { key: "calendar", label: "Calendar", description: "The event calendar, event pages, “Add to calendar” and subscription feeds, and the upcoming-events section of the weekly digest." },
] as const;

export type FeatureKey = (typeof FEATURES)[number]["key"];
export type FeatureFlags = Record<FeatureKey, boolean>;

export const FEATURES_SETTING_KEY = "features";

/** Turn the stored jsonb into a complete flag map. Missing/invalid keys default to enabled; unknown keys are dropped. */
export function parseFeatureFlags(raw: unknown): FeatureFlags {
  const obj = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  return Object.fromEntries(FEATURES.map((f) => [f.key, obj[f.key] === false ? false : true])) as FeatureFlags;
}

export const defaultFeatureFlags = (): FeatureFlags => parseFeatureFlags(null);
