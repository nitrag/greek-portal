import { NextResponse, type NextRequest } from "next/server";
import { isOfficer, resolveMember } from "@/server/authz";
import { getDownloadUrl } from "@/server/discussion";

/** Authorize like the post the file is on, then 302 to a short-lived presigned S3 URL. */
export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const m = await resolveMember();
  if (m.state !== "member") return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await ctx.params;
  const url = await getDownloadUrl({ memberId: m.member.id, isOfficer: isOfficer(m) }, id);
  if (!url) return NextResponse.json({ error: "not found" }, { status: 404 });
  return new NextResponse(null, { status: 302, headers: { Location: url, "Cache-Control": "private, no-store" } });
}
