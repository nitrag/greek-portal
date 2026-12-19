"use server";

import { labelForRole } from "@/lib/format";
import { requireOfficer } from "@/server/authz";
import { getDb } from "@/db";
import { applyImport, dryRun } from "@/server/import/apply";
import { loadColumnMap } from "@/server/import/columns";
import { revalidatePath } from "next/cache";
import { scheduleGeocoding } from "@/server/geocode/schedule";
import { isLastOfficerError, LAST_OFFICER_MESSAGE } from "@/server/members";

export type PreviewState =
  | null
  | { ok: false; error: string }
  | {
      ok: true;
      previewId: string;
      csv: string;
      summary: Record<string, number>;
      rowErrors: { line: number; message: string }[];
      rows: { line: number; name: string; action: string; notes: string[]; warnings: string[]; possibleDup: boolean }[];
    };

export type ConfirmState =
  | null
  | { ok: false; message: string }
  | { ok: true; message: string; applied: { new: number; update: number; skipped: number } };

const MAX_BYTES = 2_000_000;

export async function previewImport(_p: PreviewState, fd: FormData): Promise<PreviewState> {
  await requireOfficer();
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Choose a CSV file" };
  if (file.size > MAX_BYTES) return { ok: false, error: "File is too large" };
  const csv = await file.text();
  let columns;
  try {
    columns = loadColumnMap();
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Invalid column mapping" };
  }
  const { parsed, plan, summary } = await dryRun(getDb(), csv, columns);
  if (parsed.columnErrors.length) {
    return { ok: false, error: `CSV columns: ${parsed.columnErrors.join("; ")}` };
  }
  return {
    ok: true,
    previewId: crypto.randomUUID(),
    csv,
    summary,
    rowErrors: parsed.errors,
    rows: plan
      .filter((r) => r.action !== "unchanged")
      .map((r) => ({ line: r.line, name: r.name, action: r.action, notes: r.roleChange ? [`role \u2192 ${labelForRole(r.roleChange.to)}`] : [], warnings: r.warnings, possibleDup: r.action === "new" && r.warnings.length > 0 })),
  };
}

export async function confirmImport(_p: ConfirmState, fd: FormData): Promise<ConfirmState> {
  const m = await requireOfficer();
  const csv = String(fd.get("csv") ?? "");
  const skipLines = fd.getAll("skip").map(Number).filter(Number.isInteger);
  if (!csv) return { ok: false, message: "Nothing to import" };
  const dupLines = new Set(fd.getAll("dup").map(Number));
  // "dup" checkboxes are "import anyway"; unchecked ones are skipped
  const importAnyway = new Set(fd.getAll("importAnyway").map(Number));
  for (const l of dupLines) if (!importAnyway.has(l)) skipLines.push(l);
  let columns;
  try {
    columns = loadColumnMap();
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Invalid column mapping" };
  }
  let r;
  try {
    r = await applyImport(getDb(), csv, { actorId: m.member.id, via: "web", skipLines, columns });
  } catch (e) {
    // the import is one transaction: nothing was applied
    if (isLastOfficerError(e)) return { ok: false, message: `Nothing was imported. ${LAST_OFFICER_MESSAGE}` };
    throw e;
  }
  revalidatePath("/admin/members");
  scheduleGeocoding();
  return {
    ok: true,
    message: `Imported: ${r.applied.new} new, ${r.applied.update} updated, ${r.applied.skipped} skipped.`,
    applied: { new: r.applied.new, update: r.applied.update, skipped: r.applied.skipped },
  };
}
