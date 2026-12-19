import { NextResponse, type NextRequest } from "next/server";
import type { StoredObject } from "./storage";

const IMMUTABLE = "public, max-age=31536000, immutable";
const SHORT = "public, max-age=300";

/**
 * Response for a public branding image. A request carrying the current `?v=` is cacheable forever
 * (the version changes whenever the image does); anything else gets 5 minutes. Honors If-None-Match.
 * `shortCache` forces the 5 minute policy: a stand-in served while the real (uploaded) object is missing must never be immutable.
 */
export function brandingImageResponse(
  req: NextRequest,
  img: { stored: StoredObject; contentType: string; version: string } | { bytes: ArrayBuffer; etag: string; contentType: string; version: string },
  opts: { shortCache?: boolean } = {},
): NextResponse {
  const cache = !opts.shortCache && req.nextUrl.searchParams.get("v") === img.version ? IMMUTABLE : SHORT;
  const etag = "stored" in img ? (img.stored.etag ?? `"${img.version}"`) : img.etag;
  const headers: Record<string, string> = { "Content-Type": img.contentType, "Cache-Control": cache, ETag: etag };
  const match = req.headers.get("if-none-match");
  if (match && match.split(",").some((t) => t.trim() === etag || t.trim() === `W/${etag}`)) {
    if ("stored" in img) void img.stored.body.cancel().catch(() => {});
    return new NextResponse(null, { status: 304, headers });
  }
  if ("stored" in img) {
    if (img.stored.size !== undefined) headers["Content-Length"] = String(img.stored.size);
    return new NextResponse(img.stored.body, { status: 200, headers });
  }
  return new NextResponse(img.bytes, { status: 200, headers });
}
