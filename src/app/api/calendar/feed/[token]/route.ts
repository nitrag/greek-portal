import { NextResponse } from "next/server";
import { buildCalendar } from "@/lib/ical";
import { getBranding } from "@/server/branding";
import { appTz } from "@/lib/calendar";
import { listFeedEvents, resolveFeedToken } from "@/server/events";
import { isFeatureEnabled } from "@/server/features";

const baseUrl = () => (process.env.BETTER_AUTH_URL || "http://localhost:3100").replace(/\/$/, "");
const notFound = () => new NextResponse("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });

/** Public (no session): the secret token identifies the member. Calendar apps poll this. */
export async function GET(_req: Request, ctx: { params: Promise<{ token: string }> }) {
  if (!(await isFeatureEnabled("calendar"))) return notFound();
  const { token: raw } = await ctx.params;
  const caller = await resolveFeedToken(raw.replace(/\.ics$/i, ""));
  if (!caller) return notFound();
  const body = buildCalendar(await listFeedEvents(caller), { tz: appTz(), baseUrl: baseUrl(), name: (await getBranding()).siteName });
  return new NextResponse(body, {
    headers: { "Content-Type": "text/calendar; charset=utf-8", "Cache-Control": "private, max-age=300", "X-Robots-Tag": "noindex" },
  });
}
