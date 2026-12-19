/** Geocode pending/changed addresses. Prints counts only. Run: npm run geocode */
import { closeDb } from "@/db";
import { isFeatureEnabled } from "@/server/features";
import { runGeocoding } from "@/server/geocode";

isFeatureEnabled("map")
  .then(async (on) => {
    if (!on) return console.log(JSON.stringify({ skipped: true }));
    const r = await runGeocoding(5000);
    console.log(`geocoded: ok=${r.ok} failed=${r.failed} retry-later=${r.skipped}`);
  })
  .catch((e) => {
    console.error(e instanceof Error ? e.message : "geocoding failed");
    process.exitCode = 1;
  })
  .finally(() => closeDb());
