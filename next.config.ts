import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  reactCompiler: true,
  turbopack: {
    root: process.cwd(),
  },
  poweredByHeader: false,
  compress: true,
  images: {
    formats: ["image/avif", "image/webp"],
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
    ];
  },
  async redirects() {
    return [
      {
        source: "/dashboard/:path*",
        destination: "https://quanly.inntechclub.com/dashboard/:path*",
        permanent: false,
      },
      {
        source: "/dashboard",
        destination: "https://quanly.inntechclub.com/dashboard",
        permanent: false,
      },
      {
        source: "/login",
        destination: "https://quanly.inntechclub.com/login",
        permanent: false,
      },
      {
        source: "/recruitment",
        destination: "/#lien-he",
        permanent: false,
      },
      {
        source: "/events",
        destination: "/#su-kien",
        permanent: false,
      },
      {
        source: "/competitions",
        destination: "/#su-kien",
        permanent: false,
      },
      {
        source: "/products",
        destination: "/#du-an",
        permanent: false,
      },
      {
        source: "/blog",
        destination: "/#su-kien",
        permanent: false,
      },
    ];
  },
};

export default nextConfig;
