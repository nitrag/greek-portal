import { readFileSync } from "node:fs";
import { getDb, closeDb } from "@/db";
import { applyImport, dryRun, promoteOfficers } from "@/server/import/apply";
import { loadColumnMap } from "@/server/import/columns";

async function main() {
  const args = process.argv.slice(2);
  const flag = (name: string) => {
    const i = args.indexOf(name);
    return i >= 0 ? (args[i + 1] ?? "") : undefined;
  };
  const officers = (flag("--officers") ?? "").split(",").filter(Boolean);
  const columnsPath = flag("--columns");
  const valueOf = new Set(["--officers", "--columns"]);
  const file = args.find((a, i) => !a.startsWith("--") && !valueOf.has(args[i - 1] ?? ""));
  if (!file) {
    console.error(
      "usage: npm run import:csv -- <file> [--columns config/import-columns.json] [--officers a@x.com,b@y.com]",
    );
    process.exit(1);
  }
  const columns = loadColumnMap(columnsPath);
  const text = readFileSync(file, "utf8");
  const db = getDb();

  const { parsed, summary } = await dryRun(db, text, columns);
  if (parsed.columnErrors.length) {
    console.error(`CSV columns: ${parsed.columnErrors.join("; ")}`);
    process.exit(1);
  }
  console.log("preview:", JSON.stringify(summary), `rowErrors=${parsed.errors.length}`);

  const result = await applyImport(db, text, { actorId: null, via: "import", columns });
  console.log("applied:", JSON.stringify(result.applied));

  if (officers.length) {
    const r = await promoteOfficers(db, officers, null);
    console.log(`officers promoted: ${r.promoted}, emails not found: ${r.notFound}`);
  }
  await closeDb();
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : "import failed");
  process.exit(1);
});
