import { NextResponse } from "next/server";
import { runNotificationDelivery } from "@/server/notify-dispatch";

// Daily safety net on hosts that can't run /api/cron/notify often: the same delivery run, which also sends the
// email queue.
export const maxDuration = 60;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  return NextResponse.json(await runNotificationDelivery());
}

export const POST = GET;
