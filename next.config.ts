import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  reactCompiler: true,
  /* Proxy tự quyết định trailing slash: route hợp lệ → 308, còn lại → 404. */
  skipTrailingSlashRedirect: true,
  experimental: {
    agentUpgrade: "security",
  },
};

export default nextConfig;
