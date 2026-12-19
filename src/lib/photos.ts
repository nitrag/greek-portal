/** Gallery limits and key rules shared by browser and server. No imports: stays client-safe. */
export const MAX_BATCH = 50;
export const MAX_ORIGINAL_BYTES = 50 * 1024 * 1024;
export const MAX_DERIVED_BYTES = 25 * 1024 * 1024; // display versions (2200px JPEG) are far smaller
export const MAX_THUMB_BYTES = 2 * 1024 * 1024;
export const DISPLAY_MAX_EDGE = 2200;
export const DISPLAY_QUALITY = 0.9;
export const THUMB_MAX_EDGE = 600;
export const THUMB_QUALITY = 0.8;
export const MAX_TITLE_LENGTH = 120;
export const MAX_COMMENT_LENGTH = 2000;
export const PAGE_SIZE = 48;

/** extension -> canonical mime. Browsers often leave HEIC's type blank, so the extension decides. */
const TYPES: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  heic: "image/heic",
  heif: "image/heif",
};
export const PHOTO_ACCEPT = "image/jpeg,image/png,image/webp,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.heic,.heif";

export const photoExtension = (name: string): string => {
  const i = name.lastIndexOf(".");
  return i < 0 ? "" : name.slice(i + 1).toLowerCase();
};

export type OriginalMeta = { name: string; size: number; type: string };

/** The mime to store for an original, or null if the type is not allowed. */
export function originalMime(f: OriginalMeta): string | null {
  const canon = TYPES[photoExtension(f.name)];
  if (!canon) return null;
  const declared = (f.type || "").trim().toLowerCase().split(";")[0];
  if (declared && declared !== canon && !(canon.startsWith("image/hei") && declared.startsWith("image/hei"))) return null;
  return canon;
}

export function validateOriginal(f: OriginalMeta): string | null {
  if (!f.name.trim()) return "File has no name.";
  if (!originalMime(f)) return `${f.name}: only JPEG, PNG, WebP and HEIC photos are allowed.`;
  if (!Number.isFinite(f.size) || f.size <= 0) return `${f.name}: file is empty.`;
  if (f.size > MAX_ORIGINAL_BYTES) return `${f.name}: larger than ${MAX_ORIGINAL_BYTES / 1024 / 1024} MB.`;
  return null;
}

/** Folder (no trailing slash) holding all three objects of a photo. */
export function photoKeyDir(photoId: string, at: Date): string {
  return `gallery/${at.getUTCFullYear()}/${String(at.getUTCMonth() + 1).padStart(2, "0")}/${photoId}`;
}

export const photoUrl = (id: string, variant: "display" | "thumb" | "original") => `/api/photos/${id}/${variant}`;

export type PhotoSort = "newest" | "oldest";

export type GalleryFilters = {
  tags: string[]; // slugs
  year: number | null;
  by: string | null; // uploader member id
  sort: PhotoSort;
};

/** `/gallery?...` for a filter state (defaults are omitted). */
export function galleryHref(f: GalleryFilters, extra: Record<string, string> = {}): string {
  const q = new URLSearchParams();
  if (f.tags.length) q.set("tags", f.tags.join(","));
  if (f.year) q.set("year", String(f.year));
  if (f.by) q.set("by", f.by);
  if (f.sort === "oldest") q.set("sort", "oldest");
  for (const [k, v] of Object.entries(extra)) q.set(k, v);
  const s = q.toString();
  return s ? `/gallery?${s}` : "/gallery";
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (s: unknown): s is string => typeof s === "string" && UUID_RE.test(s);

/** Parse the URL query into filters (lenient: bad values are dropped). */
export function parseFilters(sp: Record<string, string | string[] | undefined>): GalleryFilters {
  const one = (k: string) => (Array.isArray(sp[k]) ? sp[k]![0] : sp[k]) ?? "";
  const year = Number(one("year"));
  const by = one("by");
  return {
    tags: [...new Set(one("tags").split(",").map((t) => t.trim().toLowerCase()).filter(Boolean))].slice(0, 10),
    year: Number.isInteger(year) && year >= 1900 && year <= 2200 ? year : null,
    by: isUuid(by) ? by.toLowerCase() : null,
    sort: one("sort") === "oldest" ? "oldest" : "newest",
  };
}

export type GalleryItem = {
  id: string;
  title: string;
  takenAt: string; // ISO instant
  width: number;
  height: number;
  uploaderId: string;
};
