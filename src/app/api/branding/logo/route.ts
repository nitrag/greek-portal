import { NextResponse, type NextRequest } from "next/server";
import { logoContentType } from "@/lib/branding";
import { getBranding } from "@/server/branding";
import { brandingImageResponse } from "@/server/branding-image";
import { getObject } from "@/server/storage";

/** Public (the sign-in page shows it): streams the logo. Pages add `?v=<logoVersion>`; a matching version is cached for a year. */
export async function GET(req: NextRequest) {
  const { logoKey, logoVersion } = await getBranding();
  const obj = logoKey ? await getObject(logoKey) : null;
  if (!logoKey || !obj) return NextResponse.json({ error: "not found" }, { status: 404 });
  return brandingImageResponse(req, { stored: obj, contentType: logoContentType(logoKey), version: String(logoVersion) });
}
