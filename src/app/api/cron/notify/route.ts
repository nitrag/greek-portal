import { NextResponse } from "next/server";
import { runNotificationDelivery } from "@/server/notify-dispatch";

// Every ~5 minutes: push new notifications, email the unread ones after the admin-set delay, the 9am summary,
// then the email queue.
export const maxDuration = 60;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  return NextResponse.json(await runNotificationDelivery());
}

export const POST = GET;
