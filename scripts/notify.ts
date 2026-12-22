/**
 * Run the notify cron locally (push, unread-email fallback, 9am summary, pending access request reminder, email queue). Prints counts only.
 * Run once: npm run notify. Keep running every minute: npm run notify -- --watch
 */
import { closeDb } from "@/db";
import { runNotificationDelivery } from "@/server/notify-dispatch";

const once = async () => {
  const r = await runNotificationDelivery();
  console.log(
    `notify: dispatched=${r.dispatched} pushed=${r.pushed} emailed=${r.emailed} fallback=${r.fallbackEmails} summaries=${r.summaries} requestReminders=${r.requestReminders} mail sent=${r.mail.sent} failed=${r.mail.failed} skipped=${r.mail.skipped}`,
  );
};

async function main() {
  if (!process.argv.includes("--watch")) return once();
  for (;;) {
    await once().catch((e) => console.error(e instanceof Error ? e.message : "notify failed"));
    await new Promise((r) => setTimeout(r, 60_000));
  }
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : "notify failed");
    process.exitCode = 1;
  })
  .finally(() => closeDb());
