import { after } from "next/server";
import { isFeatureEnabled } from "@/server/features";
import { runGeocoding } from "./index";

/**
 * Kick off geocoding for any pending/changed addresses after the current response is sent.
 * Best effort: the daily cron (/api/cron/geocode) picks up anything this misses.
 */
export function scheduleGeocoding() {
  after(async () => {
    try {
      if (!(await isFeatureEnabled("map"))) return;
      const r = await runGeocoding(1000);
      if (r.ok || r.failed) console.info(`[geocode] ok=${r.ok} failed=${r.failed} skipped=${r.skipped}`);
    } catch (e) {
      console.error("[geocode] background run failed", e instanceof Error ? e.message : e);
    }
  });
}
