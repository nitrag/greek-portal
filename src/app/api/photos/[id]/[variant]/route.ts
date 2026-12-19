import { NextResponse, type NextRequest } from "next/server";
import { resolveMember } from "@/server/authz";
import { isFeatureEnabled } from "@/server/features";
import { dailyRedirectCacheControl } from "@/server/storage";
import { getPhotoUrl, type Variant } from "@/server/photos/serve";

const VARIANTS = new Set<string>(["display", "thumb", "original"]);

/** Members only. 302 to a presigned URL (5 minutes for originals, daily-stable for display/thumb); the bucket and its keys are never exposed. Removed photos are gone. */
export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string; variant: string }> }) {
  const m = await resolveMember();
  if (m.state !== "member") return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!(await isFeatureEnabled("gallery"))) return NextResponse.json({ error: "not found" }, { status: 404 });
  const { id, variant } = await ctx.params;
  if (!VARIANTS.has(variant)) return NextResponse.json({ error: "not found" }, { status: 404 });
  const url = await getPhotoUrl(id, variant as Variant);
  if (!url) return NextResponse.json({ error: "not found" }, { status: 404 });
  // originals: 5-minute URL, never cached. display/thumb: daily-stable URL, so the redirect is reusable until the UTC day ends
  const cache = variant === "original" ? "private, no-store" : dailyRedirectCacheControl(240);
  return new NextResponse(null, { status: 302, headers: { Location: url, "Cache-Control": cache } });
}
