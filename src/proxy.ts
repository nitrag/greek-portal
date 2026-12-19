import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

// Cheap check only: real authorization happens in src/server/authz.ts.
const PUBLIC = [
  "/login",
  "/setup",
  "/api/auth",
  "/api/cron",
  "/api/calendar/feed",
  "/api/branding/logo",
  "/api/branding/icon",
  "/manifest.webmanifest",
  // service worker for push notifications
  "/sw.js",
  // Weekly Digest unsubscribe: the signed token in the link is the credential
  "/unsubscribe",
  "/api/unsubscribe",
];

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (PUBLIC.some((p) => pathname === p || pathname.startsWith(p + "/"))) {
    return NextResponse.next();
  }
  if (!getSessionCookie(request)) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|svg|gif|webp|ico|txt|webmanifest)$).*)"],
};
