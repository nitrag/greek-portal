import type { Metadata, Viewport } from "next";
import { connection } from "next/server";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { brandingCss, iconSrc, iconVersion } from "@/lib/branding";
import { getBranding } from "@/server/branding";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export async function generateMetadata(): Promise<Metadata> {
  const b = await getBranding();
  const { siteName } = b;
  const v = iconVersion(b);
  return {
    title: { default: siteName, template: `%s · ${siteName}` },
    applicationName: siteName,
    description: `Private member portal for ${siteName}.`,
    manifest: "/manifest.webmanifest",
    icons: {
      // the small one first: browsers take it for the tab; the bigger ones serve high-DPI and pinned tiles
      icon: [
        { url: iconSrc("48", v), sizes: "48x48", type: "image/png" },
        { url: iconSrc("192", v), sizes: "192x192", type: "image/png" },
        { url: iconSrc("512", v), sizes: "512x512", type: "image/png" },
      ],
      apple: [{ url: iconSrc("180", v), sizes: "180x180", type: "image/png" }],
    },
    appleWebApp: { capable: true, title: siteName, statusBarStyle: "default" },
    other: { "apple-mobile-web-app-capable": "yes" }, // Next only emits the newer mobile-web-app-capable; iOS still reads this one
  };
}

export async function generateViewport(): Promise<Viewport> {
  const { primaryColor } = await getBranding();
  // viewport-fit=cover lets standalone mode use the full screen; chrome pads itself with env(safe-area-inset-*)
  return { themeColor: primaryColor, viewportFit: "cover" };
}

export default async function RootLayout({ children }: LayoutProps<"/">) {
  await connection(); // branding comes from the database: never prerender it
  const branding = await getBranding();
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <head>
        {/* colors are validated #RRGGBB values (see parseBranding) */}
        <style dangerouslySetInnerHTML={{ __html: brandingCss(branding) }} />
      </head>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
