import { eq, inArray } from "drizzle-orm";
import { members, memberEmails } from "@/db/schema";
import type { Db, Tx } from "@/db";
import { audit } from "../audit";
import { addressHash } from "../geocode/hash";
import type { ColumnMap } from "./columns";
import { parseCsv, type ParseResult } from "./parse";
import { planImport, summarize, type ExistingMember, type PlanRow } from "./plan";

type Handle = Db | Tx;

export async function loadExisting(db: Handle): Promise<ExistingMember[]> {
  const [rows, emails] = await Promise.all([
    db.select().from(members),
    db.select().from(memberEmails),
  ]);
  const byMember = new Map<string, { email: string; isPrimary: boolean }[]>();
  for (const e of emails) {
    const list = byMember.get(e.memberId) ?? [];
    list.push({ email: e.email, isPrimary: e.isPrimary });
    byMember.set(e.memberId, list);
  }
  return rows.map((a) => ({
    id: a.id,
    memberEditedAt: a.memberEditedAt,
    status: a.status,
    role: a.role,
    externalId: a.externalId,
    memberNumber: a.memberNumber,
    nationalNumber: a.nationalNumber,
    sourceStatus: a.sourceStatus,
    salutation: a.salutation,
    firstName: a.firstName,
    middleName: a.middleName,
    lastName: a.lastName,
    preferredName: a.preferredName,
    joinedOn: a.joinedOn,
    graduatedOn: a.graduatedOn,
    birthdate: a.birthdate,
    street: a.street,
    city: a.city,
    state: a.state,
    postalCode: a.postalCode,
    country: a.country,
    phone: a.phone,
    workPhone: a.workPhone,
    mobile: a.mobile,
    emails: byMember.get(a.id) ?? [],
  }));
}

export async function dryRun(db: Handle, csvText: string, columns: ColumnMap = {}) {
  const parsed: ParseResult = parseCsv(csvText, new Date(), columns);
  const plan = planImport(parsed.rows, await loadExisting(db));
  return { parsed, plan, summary: summarize(plan) };
}

/**
 * Apply an import in one transaction. The plan is recomputed from the current DB state.
 * `skipLines` are "possible duplicate" new rows the officer chose not to import.
 */
export async function applyImport(
  db: Db,
  csvText: string,
  opts: { actorId: string | null; via: "web" | "import"; skipLines?: number[]; columns?: ColumnMap },
) {
  return db.transaction(async (tx) => {
    const parsed = parseCsv(csvText, new Date(), opts.columns ?? {});
    const plan = planImport(parsed.rows, await loadExisting(tx));
    const skip = new Set(opts.skipLines ?? []);
    const applied = { new: 0, update: 0, skipped: 0 };
    const touched: string[] = [];

    for (const r of plan) {
      if (r.action === "new" && !skip.has(r.line)) {
        const id = await insertNew(tx, r, opts.actorId);
        if (r.roleChange) await auditRoleChange(tx, id, r.roleChange, opts);
        applied.new++;
      } else if (r.action === "update") {
        await tx
          .update(members)
          .set({ ...r.fields, updatedBy: opts.actorId })
          .where(eq(members.id, r.memberId!));
        if (r.roleChange) await auditRoleChange(tx, r.memberId!, r.roleChange, opts);
        if (r.emails.length) {
          await tx
            .insert(memberEmails)
            .values(r.emails.map((e) => ({ memberId: r.memberId!, ...e })))
            .onConflictDoNothing();
        }
        touched.push(r.memberId!);
        applied.update++;
      } else applied.skipped++;
    }

    // address changed by the import: drop the stale pin and queue re-geocoding
    if (touched.length) {
      const rows = await tx.select().from(members).where(inArray(members.id, touched));
      for (const a of rows) {
        if (a.addressHash !== null && a.addressHash !== addressHash(a)) {
          await tx.update(members).set({ lat: null, lng: null, geocodeStatus: "pending" }).where(eq(members.id, a.id));
        }
      }
    }

    await audit(tx, {
      actorId: opts.actorId,
      via: opts.via,
      action: "import",
      tableName: "members",
      newValue: { ...applied, summary: summarize(plan), rowErrors: parsed.errors.length },
    });
    return { applied, summary: summarize(plan), touched };
  });
}

async function auditRoleChange(
  tx: Tx,
  memberId: string,
  change: { from: string | null; to: string },
  opts: { actorId: string | null; via: "web" | "import" },
) {
  await audit(tx, {
    actorId: opts.actorId,
    via: opts.via,
    action: "members.role_change",
    tableName: "members",
    rowId: memberId,
    oldValue: { role: change.from },
    newValue: { role: change.to, reason: "graduated" },
  });
}

async function insertNew(tx: Tx, r: PlanRow, actorId: string | null): Promise<string> {
  const f = r.fields as Required<NonNullable<PlanRow["fields"]>>;
  const [row] = await tx
    .insert(members)
    .values({ ...f, updatedBy: actorId })
    .returning({ id: members.id });
  if (r.emails.length) {
    await tx
      .insert(memberEmails)
      .values(r.emails.map((e) => ({ memberId: row.id, ...e })))
      .onConflictDoNothing();
  }
  return row.id;
}

/** Promote the members owning these emails to officer. Returns how many were promoted. */
export async function promoteOfficers(db: Db, emails: string[], actorId: string | null) {
  const wanted = emails.map((e) => e.trim().toLowerCase()).filter(Boolean);
  if (!wanted.length) return { promoted: 0, notFound: 0 };
  return db.transaction(async (tx) => {
    const found = await tx
      .select({ memberId: memberEmails.memberId, email: memberEmails.email })
      .from(memberEmails)
      .where(inArray(memberEmails.email, wanted));
    const ids = [...new Set(found.map((f) => f.memberId))];
    for (const id of ids) {
      const [before] = await tx.select({ role: members.role }).from(members).where(eq(members.id, id));
      if (before.role === "officer") continue;
      await tx
        .update(members)
        .set({ role: "officer", updatedBy: actorId })
        .where(eq(members.id, id));
      await audit(tx, {
        actorId,
        via: "import",
        action: "members.role_change",
        tableName: "members",
        rowId: id,
        oldValue: { role: before.role },
        newValue: { role: "officer" },
      });
    }
    const foundEmails = new Set(found.map((f) => f.email));
    return { promoted: ids.length, notFound: wanted.filter((w) => !foundEmails.has(w)).length };
  });
}
