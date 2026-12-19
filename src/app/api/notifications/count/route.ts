import { NextResponse } from "next/server";
import { isOfficer, resolveMember } from "@/server/authz";
import { unreadNotificationCount } from "@/server/discussion";

export async function GET() {
  const m = await resolveMember();
  if (m.state !== "member") return NextResponse.json({ count: 0 }, { status: 401 });
  const count = await unreadNotificationCount({ memberId: m.member.id, isOfficer: isOfficer(m) });
  return NextResponse.json({ count });
}
