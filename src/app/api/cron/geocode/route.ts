import { NextResponse } from "next/server";
import { isFeatureEnabled } from "@/server/features";
import { runGeocoding } from "@/server/geocode";

export const maxDuration = 60;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  if (!(await isFeatureEnabled("map"))) return NextResponse.json({ skipped: true });
  return NextResponse.json(await runGeocoding(1000));
}

export const POST = GET;
