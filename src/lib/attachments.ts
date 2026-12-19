/** Attachment limits and validation shared by the browser and the server. No imports: stays client-safe. */

export const MAX_FILES_PER_POST = 10;
export const MAX_FILE_BYTES = 25 * 1024 * 1024;
export const MAX_FILENAME_LENGTH = 150;

const IMAGE = {
  jpg: ["image/jpeg"],
  jpeg: ["image/jpeg"],
  png: ["image/png"],
  gif: ["image/gif"],
  webp: ["image/webp"],
  heic: ["image/heic", "image/heif"],
} as const;

/** extension -> acceptable declared MIME types (first is canonical). Extension AND mime must both match. */
export const ALLOWED_TYPES: Record<string, readonly string[]> = {
  ...IMAGE,
  pdf: ["application/pdf"],
  txt: ["text/plain"],
  csv: ["text/csv", "application/csv", "application/vnd.ms-excel", "text/plain"],
  doc: ["application/msword"],
  docx: ["application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
  xls: ["application/vnd.ms-excel"],
  xlsx: ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
  ppt: ["application/vnd.ms-powerpoint"],
  pptx: ["application/vnd.openxmlformats-officedocument.presentationml.presentation"],
  zip: ["application/zip", "application/x-zip-compressed"],
};

/** Value for an <input accept> attribute. */
export const ACCEPT_ATTR = Object.keys(ALLOWED_TYPES)
  .map((e) => "." + e)
  .join(",");

/** Image types we render inline as thumbnails (HEIC is not displayable in most browsers). */
const DISPLAYABLE_IMAGES = new Set(["image/jpeg", "image/png", "image/gif", "image/webp"]);
export const isDisplayableImage = (mime: string) => DISPLAYABLE_IMAGES.has(mime);

export type FileMeta = { name: string; size: number; type: string };

export function fileExtension(name: string): string {
  const i = name.lastIndexOf(".");
  return i < 0 ? "" : name.slice(i + 1).toLowerCase();
}

/** The mime to use when the browser declares none (e.g. HEIC on some platforms). */
export function canonicalMime(name: string): string | null {
  return ALLOWED_TYPES[fileExtension(name)]?.[0] ?? null;
}

/** Declared mime, falling back to the canonical one for the extension when blank. */
export function effectiveMime(f: FileMeta): string {
  return (f.type || "").trim().toLowerCase().split(";")[0] || canonicalMime(f.name) || "";
}

/** Error message for one file, or null if acceptable. */
export function validateFile(f: FileMeta): string | null {
  if (!f.name.trim()) return "File has no name.";
  const allowed = ALLOWED_TYPES[fileExtension(f.name)];
  if (!allowed) return `${f.name}: this file type is not allowed.`;
  if (!allowed.includes(effectiveMime(f))) return `${f.name}: file type does not match its extension.`;
  if (!Number.isFinite(f.size) || f.size <= 0) return `${f.name}: file is empty.`;
  if (f.size > MAX_FILE_BYTES) return `${f.name}: larger than ${formatBytes(MAX_FILE_BYTES)}.`;
  return null;
}

/** Error when attaching `adding` more files to a post that already has `existing`. */
export function validateCount(existing: number, adding: number): string | null {
  if (existing + adding > MAX_FILES_PER_POST) return `You can attach at most ${MAX_FILES_PER_POST} files to a post.`;
  return null;
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)} MB`;
}

/** Display filename: no path parts or control characters, bounded length (extension kept). */
export function cleanFilename(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "";
  let s = base.replace(/[\u0000-\u001f\u007f"]/g, "").trim();
  if (s.length > MAX_FILENAME_LENGTH) {
    const ext = fileExtension(s);
    s = s.slice(0, MAX_FILENAME_LENGTH - ext.length - 1) + "." + ext;
  }
  return s || "file";
}

/** Storage-key-safe filename: ASCII letters, digits, dot, dash, underscore. */
export function safeKeyName(name: string): string {
  const clean = cleanFilename(name);
  const ext = fileExtension(clean);
  const stem = (ext ? clean.slice(0, -(ext.length + 1)) : clean)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "")
    .slice(0, 80);
  return `${stem || "file"}${ext ? "." + ext : ""}`;
}

export type AttachmentView = { id: string; filename: string; mimeType: string; size: number };
