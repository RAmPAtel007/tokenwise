import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Data lives in a local SQLite file and every request is computed fresh in a
  // few milliseconds, so the classic request-time rendering model is the
  // simplest correct choice (no Cache Components layer to invalidate).
  cacheComponents: false,
  // Native SQLite driver must stay a Node.js require, not be bundled.
  serverExternalPackages: ["better-sqlite3"],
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
