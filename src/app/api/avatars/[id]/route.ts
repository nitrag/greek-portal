import { NextResponse, type NextRequest } from "next/server";
import { isOfficer, resolveMember } from "@/server/authz";
import { getAvatarUrl } from "@/server/avatars";
import { dailyRedirectCacheControl } from "@/server/storage";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Members only: 302 to a daily-stable presigned URL. The page adds `?v=<photo_updated_at>` so changes bust caches. */
export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const m = await resolveMember();
  if (m.state !== "member") return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await ctx.params;
  const url = UUID_RE.test(id) ? await getAvatarUrl({ isOfficer: isOfficer(m) }, id.toLowerCase()) : null;
  if (!url) return NextResponse.json({ error: "not found" }, { status: 404 });
  // the URL is stable for the UTC day, so the browser may reuse the redirect (and the image) until then
  return new NextResponse(null, { status: 302, headers: { Location: url, "Cache-Control": dailyRedirectCacheControl(60) } });
}
