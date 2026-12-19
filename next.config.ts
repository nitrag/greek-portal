import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // e2e runs a second dev server (port 3101) alongside the normal one; give it its own build dir.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  experimental: { serverActions: { bodySizeLimit: "5mb" } },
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
