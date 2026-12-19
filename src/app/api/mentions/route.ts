import { NextResponse, type NextRequest } from "next/server";
import { isOfficer, resolveMember } from "@/server/authz";
import { mentionSuggestions } from "@/server/discussion";

export async function GET(req: NextRequest) {
  const m = await resolveMember();
  if (m.state !== "member") return NextResponse.json([], { status: 401 });
  const q = req.nextUrl.searchParams.get("q") ?? "";
  const rows = await mentionSuggestions({ memberId: m.member.id, isOfficer: isOfficer(m) }, q);
  return NextResponse.json(rows);
}
