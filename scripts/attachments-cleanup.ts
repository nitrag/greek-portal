/** Delete never-attached uploads older than 24h. Prints counts only. Run: npm run attachments:cleanup */
import { closeDb } from "@/db";
import { cleanupPendingAttachments } from "@/server/discussion";
import { cleanupPendingPhotos } from "@/server/photos";

Promise.all([cleanupPendingAttachments(), cleanupPendingPhotos()])
  .then(([r, p]) => console.log(`attachments cleanup: removed=${r.removed} failed=${r.failed}; photos removed=${p.removed} failed=${p.failed}`))
  .catch((e) => {
    console.error(e instanceof Error ? e.message : "attachments cleanup failed");
    process.exitCode = 1;
  })
  .finally(() => closeDb());
