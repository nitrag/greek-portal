import { NextResponse } from "next/server";
import { runWeeklyDigest } from "@/server/digest";

// With EAGER_DRAIN_EMAIL=true the digest emails are sent in this invocation (after the response).
export const maxDuration = 60;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  return NextResponse.json(await runWeeklyDigest());
}

export const POST = GET;
