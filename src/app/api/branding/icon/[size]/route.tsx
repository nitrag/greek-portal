import { ImageResponse } from "next/og";
import { NextResponse, type NextRequest } from "next/server";
import { ICON_SIZES, iconLetter, iconVersion, type IconSize } from "@/lib/branding";
import { getBranding } from "@/server/branding";
import { brandingImageResponse } from "@/server/branding-image";
import { getObject } from "@/server/storage";

/** Generated letter icon: white initial on the brand color. Maskable keeps the letter inside the safe zone. */
async function letterIcon(size: IconSize, siteName: string, primary: string): Promise<ArrayBuffer> {
  const px = size === "maskable" ? 512 : Number(size);
  const fontSize = Math.round(px * (size === "maskable" ? 0.42 : 0.56));
  const res = new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: primary, color: "#ffffff", fontSize, fontWeight: 700 }}>
        {iconLetter(siteName)}
      </div>
    ),
    { width: px, height: px },
  );
  return res.arrayBuffer();
}

/** Public (installers fetch it without cookies): the uploaded icon streamed from storage, else a generated letter icon. */
export async function GET(req: NextRequest, ctx: { params: Promise<{ size: string }> }) {
  const { size } = await ctx.params;
  if (!(ICON_SIZES as readonly string[]).includes(size)) return NextResponse.json({ error: "not found" }, { status: 404 });
  const b = await getBranding();
  const version = iconVersion(b);
  const key = b.icon?.keys[size as IconSize];
  const obj = key ? await getObject(key) : null;
  if (obj) return brandingImageResponse(req, { stored: obj, contentType: "image/png", version });
  const bytes = await letterIcon(size as IconSize, b.siteName, b.primaryColor);
  // an uploaded icon whose object is missing (storage hiccup, bad delete) must not get its stand-in cached for a year
  return brandingImageResponse(req, { bytes, etag: `"${size}-${version}"`, contentType: "image/png", version }, { shortCache: Boolean(key) });
}
