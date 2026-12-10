import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Data lives in a local SQLite file and every request is computed fresh in a
  // few milliseconds, so the classic request-time rendering model is the
  // simplest correct choice (no Cache Components layer to invalidate).
  cacheComponents: false,
  // libSQL ships native bindings; keep it a plain Node.js require instead of bundling it.
  serverExternalPackages: ["@libsql/client", "libsql"],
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
