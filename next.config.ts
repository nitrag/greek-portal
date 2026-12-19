import type { NextConfig } from "next";

// Extra hostnames that may open the dev server, e.g. a phone on the LAN or an https tunnel for testing push:
// DEV_ORIGINS=192.168.1.20,*.trycloudflare.com (hostnames only, no scheme or port). Ignored by `next build`.
const devOrigins = (process.env.DEV_ORIGINS ?? "").split(",").map((h) => h.trim()).filter(Boolean);

const nextConfig: NextConfig = {
  // e2e runs a second dev server (port 3101) alongside the normal one; give it its own build dir.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  allowedDevOrigins: devOrigins,
  experimental: {
    serverActions: {
      bodySizeLimit: "5mb",
      ...(process.env.NODE_ENV !== "production" && devOrigins.length ? { allowedOrigins: devOrigins } : {}),
    },
  },
  async headers() {
    return [
      {
        // the push service worker must never be served stale
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Security-Policy", value: "default-src 'self'; script-src 'self'" },
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
