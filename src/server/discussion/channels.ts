import { and, asc, eq, ne, sql } from "drizzle-orm";
import { getDb, type Tx } from "@/db";
import { channels, threads } from "@/db/schema";
import { channelCreateSchema, channelEditSchema, channelSlug } from "@/lib/channels";
import { audit } from "@/server/audit";
import { isUuid } from "./read";
import { DiscussionError } from "./visibility";

/*
 * Admin channel management (Admin -> Settings -> Discussions). Callers must already be officers: these take the
 * acting member's id for the audit log and do no permission checks of their own.
 */

/** Every channel, archived included, with its thread count, in sidebar order. */
export async function listChannelsForAdmin() {
  const db = getDb();
  const [rows, counts] = await Promise.all([
    db.select().from(channels).orderBy(asc(channels.archived), asc(channels.sortOrder), asc(channels.name)),
    db.select({ channelId: threads.channelId, n: sql<number>`count(*)::int` }).from(threads).groupBy(threads.channelId),
  ]);
  const byChannel = new Map(counts.map((c) => [c.channelId, c.n]));
  return rows.map((c) => ({
    id: c.id,
    slug: c.slug,
    name: c.name,
    description: c.description,
    visibility: c.visibility,
    membersCanPost: c.membersCanPost,
    archived: c.archived,
    sortOrder: c.sortOrder,
    threadCount: byChannel.get(c.id) ?? 0,
  }));
}
export type AdminChannel = Awaited<ReturnType<typeof listChannelsForAdmin>>[number];

function firstIssue(e: { issues: { message: string }[] }) {
  return e.issues[0]?.message ?? "Check the channel details.";
}

async function loadChannel(tx: Tx, id: string) {
  if (!isUuid(id)) throw new DiscussionError("Channel not found.");
  const [row] = await tx.select().from(channels).where(eq(channels.id, id)).for("update").limit(1);
  if (!row) throw new DiscussionError("Channel not found.");
  return row;
}

/** Archiving or deleting must leave at least one open channel, or the board has nowhere to post. */
async function assertAnotherOpenChannel(tx: Tx, id: string) {
  const [{ n }] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(channels)
    .where(and(eq(channels.archived, false), ne(channels.id, id)));
  if (n === 0) throw new DiscussionError("Keep at least one open channel.");
}

const isUniqueViolation = (e: unknown) =>
  typeof e === "object" && e !== null && ((e as { code?: string }).code === "23505" || (e as { cause?: { code?: string } }).cause?.code === "23505");

export async function createChannel(actorId: string, raw: unknown): Promise<{ id: string; slug: string }> {
  const parsed = channelCreateSchema.safeParse(raw);
  if (!parsed.success) throw new DiscussionError(firstIssue(parsed.error));
  const input = parsed.data;
  const explicit = input.slug !== "";
  const base = explicit ? input.slug : channelSlug(input.name);
  if (!base) throw new DiscussionError("Give the channel an address with letters or numbers.");

  try {
    return await getDb().transaction(async (tx) => {
      // a derived address takes the first free suffix; an address the officer typed must be free as is
      const taken = new Set(
        (
          await tx
            .select({ slug: channels.slug })
            .from(channels)
            .where(sql`${channels.slug} = ${base} or ${channels.slug} like ${base + "-%"}`)
        ).map((r) => r.slug),
      );
      let slug = base;
      if (taken.has(slug)) {
        if (explicit) throw new DiscussionError(`The address “${slug}” is already used by another channel.`);
        for (let i = 2; taken.has(slug); i++) slug = `${base.slice(0, 36)}-${i}`;
      }
      const [{ max }] = await tx.select({ max: sql<number>`coalesce(max(${channels.sortOrder}), 0)::int` }).from(channels);
      const values = {
        slug,
        name: input.name,
        description: input.description || null,
        visibility: input.visibility,
        membersCanPost: input.membersCanPost,
        sortOrder: max + 1,
      };
      const [row] = await tx.insert(channels).values(values).returning({ id: channels.id, slug: channels.slug });
      await audit(tx, { actorId, action: "discussion.channel.create", tableName: "channels", rowId: row.id, newValue: values });
      return row;
    });
  } catch (e) {
    if (isUniqueViolation(e)) throw new DiscussionError("That address was just taken. Try again.");
    throw e;
  }
}

export async function updateChannel(actorId: string, id: string, raw: unknown): Promise<void> {
  const parsed = channelEditSchema.safeParse(raw);
  if (!parsed.success) throw new DiscussionError(firstIssue(parsed.error));
  const input = parsed.data;
  await getDb().transaction(async (tx) => {
    const old = await loadChannel(tx, id);
    const next = {
      name: input.name,
      description: input.description || null,
      visibility: input.visibility,
      membersCanPost: input.membersCanPost,
    };
    await tx.update(channels).set(next).where(eq(channels.id, old.id));
    await audit(tx, {
      actorId,
      action: "discussion.channel.update",
      tableName: "channels",
      rowId: old.id,
      oldValue: { name: old.name, description: old.description, visibility: old.visibility, membersCanPost: old.membersCanPost },
      newValue: next,
    });
  });
}

export async function setChannelArchived(actorId: string, id: string, archived: boolean): Promise<void> {
  await getDb().transaction(async (tx) => {
    // serialize archive/delete so two officers cannot each close one of the last two open channels
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('channels_open_guard'))`);
    const old = await loadChannel(tx, id);
    if (old.archived === archived) return;
    if (archived) await assertAnotherOpenChannel(tx, old.id);
    await tx.update(channels).set({ archived }).where(eq(channels.id, old.id));
    await audit(tx, {
      actorId,
      action: archived ? "discussion.channel.archive" : "discussion.channel.unarchive",
      tableName: "channels",
      rowId: old.id,
      oldValue: { archived: old.archived },
      newValue: { archived },
    });
  });
}

/** Swap a channel with its neighbour among channels of the same archived state. */
export async function moveChannel(actorId: string, id: string, direction: "up" | "down"): Promise<void> {
  await getDb().transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('channels_sort_order'))`);
    const target = await loadChannel(tx, id);
    const list = await tx
      .select({ id: channels.id, sortOrder: channels.sortOrder })
      .from(channels)
      .where(eq(channels.archived, target.archived))
      .orderBy(asc(channels.sortOrder), asc(channels.name));
    const i = list.findIndex((c) => c.id === target.id);
    const j = direction === "up" ? i - 1 : i + 1;
    if (i < 0 || j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    // renumber the whole group: old rows may share a sort order
    for (const [k, c] of list.entries()) {
      if (c.sortOrder !== k + 1) await tx.update(channels).set({ sortOrder: k + 1 }).where(eq(channels.id, c.id));
    }
    await audit(tx, { actorId, action: `discussion.channel.move_${direction}`, tableName: "channels", rowId: target.id });
  });
}

/** Only an empty channel can be deleted; one with threads is archived instead. */
export async function deleteChannel(actorId: string, id: string): Promise<void> {
  await getDb().transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('channels_open_guard'))`);
    const old = await loadChannel(tx, id);
    const [{ n }] = await tx.select({ n: sql<number>`count(*)::int` }).from(threads).where(eq(threads.channelId, old.id));
    if (n > 0) throw new DiscussionError("This channel has threads. Archive it instead, or delete its threads first.");
    if (!old.archived) await assertAnotherOpenChannel(tx, old.id);
    await tx.delete(channels).where(eq(channels.id, old.id));
    await audit(tx, {
      actorId,
      action: "discussion.channel.delete",
      tableName: "channels",
      rowId: old.id,
      oldValue: { slug: old.slug, name: old.name, description: old.description, visibility: old.visibility, membersCanPost: old.membersCanPost },
    });
  });
}
