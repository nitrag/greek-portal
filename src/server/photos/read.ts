import { and, asc, desc, eq, inArray, sql, type SQL } from "drizzle-orm";
import { getDb } from "@/db";
import { members, photoComments, photos, photoTags, tags } from "@/db/schema";
import { zoneAbbr } from "@/lib/format";
import { PRESET_TAGS } from "@/lib/tags";
import { PAGE_SIZE, type GalleryFilters, type GalleryItem } from "@/lib/photos";
import { nameSql } from "@/server/discussion/read";

export const appTz = () => process.env.APP_TIMEZONE || "America/New_York";

export type Caller = { memberId: string; isOfficer: boolean };

type Omit_ = "tags" | "year" | "by";

/** WHERE for active photos under the given filters; `omit` drops one facet (used for facet counts). */
function whereFor(f: GalleryFilters, omit?: Omit_): SQL {
  const conds: SQL[] = [eq(photos.status, "active")];
  if (omit !== "tags") {
    for (const slug of f.tags) {
      conds.push(sql`exists (select 1 from ${photoTags} pt join ${tags} t on t.id = pt.tag_id where pt.photo_id = ${photos.id} and t.slug = ${slug})`);
    }
  }
  if (omit !== "year" && f.year) {
    conds.push(sql`${photos.takenAt} >= make_timestamptz(${f.year}, 1, 1, 0, 0, 0, ${appTz()})`);
    conds.push(sql`${photos.takenAt} < make_timestamptz(${f.year + 1}, 1, 1, 0, 0, 0, ${appTz()})`);
  }
  if (omit !== "by" && f.by) conds.push(eq(photos.uploaderId, f.by));
  return and(...conds)!;
}

const encodeCursor = (takenAt: Date, id: string) => `${takenAt.toISOString()}|${id}`;
function decodeCursor(c: string | null | undefined): { at: string; id: string } | null {
  if (!c) return null;
  const [at, id] = c.split("|");
  if (!at || !id || Number.isNaN(Date.parse(at)) || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  return { at, id };
}

/** One page of the gallery, ordered by photo date (then id) in the requested direction. */
export async function listPhotos(
  f: GalleryFilters,
  cursor?: string | null,
  limit = PAGE_SIZE,
): Promise<{ items: GalleryItem[]; nextCursor: string | null }> {
  const c = decodeCursor(cursor);
  const desc_ = f.sort === "newest";
  const where = and(
    whereFor(f),
    c
      ? desc_
        ? sql`(${photos.takenAt}, ${photos.id}) < (${c.at}::timestamptz, ${c.id}::uuid)`
        : sql`(${photos.takenAt}, ${photos.id}) > (${c.at}::timestamptz, ${c.id}::uuid)`
      : undefined,
  );
  const rows = await getDb()
    .select({
      id: photos.id,
      title: photos.title,
      takenAt: photos.takenAt,
      width: photos.displayWidth,
      height: photos.displayHeight,
      uploaderId: photos.uploaderId,
    })
    .from(photos)
    .where(where)
    .orderBy(desc_ ? desc(photos.takenAt) : asc(photos.takenAt), desc_ ? desc(photos.id) : asc(photos.id))
    .limit(limit + 1);
  const page = rows.slice(0, limit);
  const last = page[page.length - 1];
  return {
    items: page.map((r) => ({ ...r, takenAt: r.takenAt.toISOString() })),
    nextCursor: rows.length > limit && last ? encodeCursor(last.takenAt, last.id) : null,
  };
}

export type TagFacet = { name: string; slug: string; count: number; isPreset: boolean };
export type Facets = {
  tags: TagFacet[];
  years: { year: number; count: number }[];
  uploaders: { id: string; name: string; count: number }[];
  total: number;
};

export async function getFacets(f: GalleryFilters): Promise<Facets> {
  const db = getDb();
  const tz = appTz();
  const tagRows = await db
    .select({ name: tags.name, slug: tags.slug, isPreset: tags.isPreset, count: sql<number>`count(${photos.id})::int` })
    .from(tags)
    .leftJoin(photoTags, eq(photoTags.tagId, tags.id))
    .leftJoin(photos, and(eq(photos.id, photoTags.photoId), whereFor(f, "tags")))
    .groupBy(tags.id);
  const preset = (n: string) => PRESET_TAGS.findIndex((p) => p.toLowerCase() === n.toLowerCase());
  const tagFacets = tagRows
    .filter((t) => t.isPreset || t.count > 0 || f.tags.includes(t.slug))
    .sort((a, b) =>
      a.isPreset !== b.isPreset ? (a.isPreset ? -1 : 1) : a.isPreset ? preset(a.name) - preset(b.name) : b.count - a.count || a.name.localeCompare(b.name),
    )
    .slice(0, 60);

  const yearExpr = sql<number>`extract(year from ${photos.takenAt} at time zone ${tz})::int`;
  const years = await db
    .select({ year: yearExpr, count: sql<number>`count(*)::int` })
    .from(photos)
    .where(whereFor(f, "year"))
    .groupBy(sql`1`) // by position: the zone is a bind parameter, so repeating the expression would not match
    .orderBy(sql`1 desc`);

  const uploaders = await db
    .select({ id: members.id, name: nameSql, count: sql<number>`count(*)::int` })
    .from(photos)
    .innerJoin(members, eq(members.id, photos.uploaderId))
    .where(whereFor(f, "by"))
    .groupBy(members.id)
    .orderBy(members.lastName, members.firstName);

  const [t] = await db.select({ n: sql<number>`count(*)::int` }).from(photos).where(whereFor(f));
  return { tags: tagFacets, years, uploaders, total: t?.n ?? 0 };
}

/** All tags for autocomplete (presets first), with how many active photos use each. */
export async function listAllTags(): Promise<{ name: string; isPreset: boolean; count: number }[]> {
  const rows = await getDb()
    .select({ name: tags.name, isPreset: tags.isPreset, count: sql<number>`count(${photos.id})::int` })
    .from(tags)
    .leftJoin(photoTags, eq(photoTags.tagId, tags.id))
    .leftJoin(photos, and(eq(photos.id, photoTags.photoId), eq(photos.status, "active")))
    .groupBy(tags.id)
    .orderBy(desc(tags.isPreset), desc(sql`count(${photos.id})`), tags.name);
  const preset = (n: string) => PRESET_TAGS.findIndex((p) => p === n);
  return rows.sort((a, b) => (a.isPreset !== b.isPreset ? (a.isPreset ? -1 : 1) : a.isPreset ? preset(a.name) - preset(b.name) : 0));
}

export type CommentView = {
  id: string;
  authorId: string;
  authorName: string;
  authorPhotoVersion: number | null;
  body: string;
  createdAt: string;
  hidden: boolean;
};

export type PhotoDetail = GalleryItem & {
  takenAtLocal: string; // wall clock in the portal's zone, `YYYY-MM-DDTHH:mm`
  takenAtZone: string; // that zone's short name at that moment, e.g. "EDT"
  takenAtSource: string;
  uploaderName: string;
  uploaderPhotoVersion: number | null;
  originalFilename: string;
  tags: string[];
  comments: CommentView[];
  canEdit: boolean;
  canRemove: boolean;
  viewerIsOfficer: boolean;
};

export async function listComments(c: Caller, photoId: string): Promise<CommentView[]> {
  const rows = await getDb()
    .select({
      id: photoComments.id,
      authorId: photoComments.authorId,
      authorName: nameSql,
      authorPhoto: members.photoUpdatedAt,
      body: photoComments.body,
      createdAt: photoComments.createdAt,
      hidden: photoComments.hidden,
    })
    .from(photoComments)
    .innerJoin(members, eq(members.id, photoComments.authorId))
    .where(and(eq(photoComments.photoId, photoId), c.isOfficer ? undefined : eq(photoComments.hidden, false)))
    .orderBy(asc(photoComments.createdAt), asc(photoComments.id));
  return rows.map((r) => ({
    id: r.id,
    authorId: r.authorId,
    authorName: r.authorName,
    authorPhotoVersion: r.authorPhoto ? r.authorPhoto.getTime() : null,
    body: r.body,
    createdAt: r.createdAt.toISOString(),
    hidden: r.hidden,
  }));
}

/** Everything the lightbox side panel shows. Null for unknown, pending or removed photos. */
export async function getPhotoDetail(c: Caller, id: string): Promise<PhotoDetail | null> {
  const db = getDb();
  const [r] = await db
    .select({
      id: photos.id,
      title: photos.title,
      takenAt: photos.takenAt,
      local: sql<string>`to_char(${photos.takenAt} at time zone ${appTz()}, 'YYYY-MM-DD"T"HH24:MI')`,
      source: photos.takenAtSource,
      width: photos.displayWidth,
      height: photos.displayHeight,
      uploaderId: photos.uploaderId,
      uploaderName: nameSql,
      uploaderPhoto: members.photoUpdatedAt,
      originalFilename: photos.originalFilename,
    })
    .from(photos)
    .innerJoin(members, eq(members.id, photos.uploaderId))
    .where(and(eq(photos.id, id), eq(photos.status, "active")))
    .limit(1);
  if (!r) return null;
  const tagRows = await db
    .select({ name: tags.name })
    .from(photoTags)
    .innerJoin(tags, eq(tags.id, photoTags.tagId))
    .where(eq(photoTags.photoId, id))
    .orderBy(desc(tags.isPreset), tags.name);
  return {
    id: r.id,
    title: r.title,
    takenAt: r.takenAt.toISOString(),
    takenAtLocal: r.local,
    takenAtZone: zoneAbbr(r.takenAt, appTz()),
    takenAtSource: r.source,
    width: r.width,
    height: r.height,
    uploaderId: r.uploaderId,
    uploaderName: r.uploaderName,
    uploaderPhotoVersion: r.uploaderPhoto ? r.uploaderPhoto.getTime() : null,
    originalFilename: r.originalFilename,
    tags: tagRows.map((t) => t.name),
    comments: await listComments(c, id),
    canEdit: r.uploaderId === c.memberId,
    canRemove: r.uploaderId === c.memberId || c.isOfficer,
    viewerIsOfficer: c.isOfficer,
  };
}

/** Uploader id -> name for the grid's hover captions. */
export async function uploaderNames(ids: string[]): Promise<Record<string, string>> {
  if (!ids.length) return {};
  const rows = await getDb().select({ id: members.id, name: nameSql }).from(members).where(inArray(members.id, ids));
  return Object.fromEntries(rows.map((r) => [r.id, r.name]));
}

/** Count of active photos added by other members since `since` (weekly digest). */
export async function countNewPhotos(since: Date, excludeUploader: string): Promise<number> {
  const [r] = await getDb()
    .select({ n: sql<number>`count(*)::int` })
    .from(photos)
    .where(and(eq(photos.status, "active"), sql`${photos.createdAt} > ${since}`, sql`${photos.uploaderId} <> ${excludeUploader}`));
  return r?.n ?? 0;
}
