import { getDb, closeDb } from "@/db";
import { seedBase } from "./seed-lib";

async function main() {
  const r = await seedBase(getDb());
  console.log(`seeded ${r.channels} channels and ${r.settings} settings (idempotent)`);
  await closeDb();
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : "seed failed");
  process.exit(1);
});
