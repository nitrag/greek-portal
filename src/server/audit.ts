import { auditLog } from "@/db/schema";
import type { Db, Tx } from "@/db";

export type AuditEntry = {
  actorId?: string | null;
  via?: "web" | "system" | "import";
  action: string;
  tableName?: string;
  rowId?: string;
  oldValue?: unknown;
  newValue?: unknown;
};

/** Write an audit entry. Pass the transaction handle so it commits with the change. */
export async function audit(tx: Db | Tx, e: AuditEntry) {
  await tx.insert(auditLog).values({
    actorId: e.actorId ?? null,
    via: e.via ?? "web",
    action: e.action,
    tableName: e.tableName,
    rowId: e.rowId,
    oldValue: e.oldValue ?? null,
    newValue: e.newValue ?? null,
  });
}
