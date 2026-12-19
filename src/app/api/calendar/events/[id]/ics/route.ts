import { NextResponse } from "next/server";
import { buildCalendar } from "@/lib/ical";
import { getBranding } from "@/server/branding";
import { appTz, slugify } from "@/lib/calendar";
import { isOfficer, resolveMember } from "@/server/authz";
import { getEvent } from "@/server/events";
import { isFeatureEnabled } from "@/server/features";

const baseUrl = () => (process.env.BETTER_AUTH_URL || "http://localhost:3100").replace(/\/$/, "");

/** One event as a downloadable .ics (members only; honours event visibility). */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const m = await resolveMember();
  if (m.state !== "member") return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!(await isFeatureEnabled("calendar"))) return NextResponse.json({ error: "not found" }, { status: 404 });
  const { id } = await ctx.params;
  const e = await getEvent({ memberId: m.member.id, isOfficer: isOfficer(m) }, id);
  if (!e) return NextResponse.json({ error: "not found" }, { status: 404 });
  const body = buildCalendar([e], { tz: appTz(), baseUrl: baseUrl(), name: (await getBranding()).siteName });
  return new NextResponse(body, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="${slugify(e.title)}.ics"`,
      "Cache-Control": "private, no-cache",
    },
  });
}
