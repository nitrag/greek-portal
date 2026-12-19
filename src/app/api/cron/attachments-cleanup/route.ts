import { NextResponse } from "next/server";
import { cleanupPendingAttachments } from "@/server/discussion";
import { cleanupPendingPhotos } from "@/server/photos";

export const maxDuration = 60;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  return NextResponse.json({ ...(await cleanupPendingAttachments()), photos: await cleanupPendingPhotos() });
}

export const POST = GET;
