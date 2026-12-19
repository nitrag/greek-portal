import type { Db, Tx } from "@/db";
import { channels, orgSettings, tags } from "@/db/schema";
import { defaultFeatureFlags } from "@/lib/features";
import { PRESET_TAGS, tagSlug } from "@/lib/tags";

export const CHANNELS = [
  { slug: "general", name: "General", description: "Open discussion for all members.", visibility: "all", kind: "general", membersCanPost: true, sortOrder: 1 },
  { slug: "announcements", name: "Announcements", description: "Official announcements from the officers.", visibility: "all", kind: "general", membersCanPost: false, sortOrder: 2 },
  { slug: "board", name: "Board", description: "Board business, visible to all members.", visibility: "all", kind: "board", membersCanPost: false, sortOrder: 3 },
  { slug: "officers", name: "Officers", description: "Officers only.", visibility: "officers", kind: "general", membersCanPost: true, sortOrder: 4 },
] as const;

const SETTINGS: Record<string, unknown> = {
  org_name: "Greek",
  timezone: process.env.APP_TIMEZONE || "America/New_York",
  features: defaultFeatureFlags(),
};

/** Idempotently insert the base channels and org settings. */
export async function seedBase(db: Db | Tx) {
  for (const c of CHANNELS) {
    await db.insert(channels).values(c).onConflictDoNothing({ target: channels.slug });
  }
  for (const [key, value] of Object.entries(SETTINGS)) {
    await db.insert(orgSettings).values({ key, value }).onConflictDoNothing({ target: orgSettings.key });
  }
  for (const name of PRESET_TAGS) {
    await db.insert(tags).values({ name, slug: tagSlug(name), isPreset: true }).onConflictDoUpdate({ target: tags.slug, set: { isPreset: true } });
  }
  return { channels: CHANNELS.length, settings: Object.keys(SETTINGS).length };
}
