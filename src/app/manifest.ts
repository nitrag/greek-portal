import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { buildManifest } from "@/lib/branding";
import { getBranding } from "@/server/branding";

/** Installable-app manifest, built from the officer-editable branding (never prerendered). Public: installers send no cookies. */
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  await connection();
  return buildManifest(await getBranding());
}
