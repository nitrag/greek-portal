/** Send the weekly summary emails now. Prints counts only. Run: npm run digest */
import { closeDb } from "@/db";
import { runWeeklyDigest } from "@/server/digest";

runWeeklyDigest()
  .then((r) => console.log(`digest: sent=${r.sent} skipped=${r.skipped}`))
  .catch((e) => {
    console.error(e instanceof Error ? e.message : "digest failed");
    process.exitCode = 1;
  })
  .finally(() => closeDb());
