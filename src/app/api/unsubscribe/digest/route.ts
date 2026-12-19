import { NextResponse, type NextRequest } from "next/server";
import { setWeeklyDigest } from "@/server/digest";
import { verifyUnsubscribeToken } from "@/server/unsubscribe-token";

/** RFC 8058 one-click unsubscribe (List-Unsubscribe-Post): the mail client POSTs here. Only turns the digest off. */
export async function POST(req: NextRequest) {
  const memberId = verifyUnsubscribeToken(req.nextUrl.searchParams.get("t") ?? "", "digest-unsubscribe");
  if (!memberId) return NextResponse.json({ error: "invalid or expired link" }, { status: 400 });
  try {
    await setWeeklyDigest(memberId, false, "unsubscribe-link");
  } catch {
    return NextResponse.json({ error: "could not unsubscribe" }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}

/** A client that opens the header URL instead gets the confirm page. */
export function GET(req: NextRequest) {
  const url = new URL("/unsubscribe/digest", req.url);
  url.searchParams.set("t", req.nextUrl.searchParams.get("t") ?? "");
  return NextResponse.redirect(url);
}
