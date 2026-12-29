import type { NextConfig } from "next";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const nextConfig: NextConfig = {
  // Every page is a plain file. The weekly job's commit triggers a new build with new data.
  output: "export",
  // Only the GitHub Pages copy sets this, because it lives under /glof-sentinel.
  basePath: process.env.NEXT_PUBLIC_BASE_PATH || undefined,
  images: { unoptimized: true },
  turbopack: {
    root: join(dirname(fileURLToPath(import.meta.url)), ".."),
    rules: { "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" } },
  },
};

export default nextConfig;
