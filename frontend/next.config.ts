import type { NextConfig } from "next";

// Server-only (never sent to the browser): where the Flask API lives.
const backendUrl = process.env.BACKEND_URL?.trim().replace(/\/+$/, "");
if (backendUrl) new URL(backendUrl); // fail fast on a malformed value

// Browser-only demo for GitHub Pages: a static export with sample data (see src/lib/demo).
const isDemo = process.env.NEXT_PUBLIC_DEMO === "1";

const nextConfig: NextConfig = {
  ...(isDemo
    ? { output: "export" as const, basePath: process.env.DEMO_BASE_PATH ?? "", trailingSlash: true, images: { unoptimized: true }, distDir: ".next-demo" }
    : { output: "standalone" as const }),
  turbopack: {
    rules: { "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" } },
  },
  // Same-origin API: the browser only ever talks to this site, so the session cookie stays first-party.
  ...(isDemo || !backendUrl
    ? {}
    : { async rewrites() { return [{ source: "/api/:path*", destination: `${backendUrl}/api/:path*` }]; } }),
};

export default nextConfig;
