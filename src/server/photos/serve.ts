import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { photos } from "@/db/schema";
import { isUuid } from "@/lib/photos";
import { presignGet, presignGetDaily } from "@/server/storage";

export type Variant = "display" | "thumb" | "original";

function disposition(kind: "inline" | "attachment", filename: string) {
  const ascii = filename.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return `${kind}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename).replace(/['()*]/g, (ch) => "%" + ch.charCodeAt(0).toString(16).toUpperCase())}`;
}

/** Presigned GET (daily-stable for display/thumb, 5 minutes for the original) for an active photo's object, or null (unknown, pending or removed). Members only: the caller checks. */
export async function getPhotoUrl(id: string, variant: Variant): Promise<string | null> {
  if (!isUuid(id)) return null;
  const [p] = await getDb()
    .select({
      originalKey: photos.originalKey,
      originalMime: photos.originalMime,
      originalFilename: photos.originalFilename,
      displayKey: photos.displayKey,
      thumbKey: photos.thumbKey,
    })
    .from(photos)
    .where(and(eq(photos.id, id), eq(photos.status, "active")))
    .limit(1);
  if (!p) return null;
  if (variant === "original") {
    return presignGet(p.originalKey, { contentType: p.originalMime, contentDisposition: disposition("attachment", p.originalFilename) });
  }
  return presignGetDaily(variant === "display" ? p.displayKey : p.thumbKey, { contentType: "image/jpeg", contentDisposition: "inline" });
}
