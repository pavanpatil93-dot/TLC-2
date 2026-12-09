import type { NextConfig } from "next";
const nextConfig: NextConfig = { reactStrictMode: true, poweredByHeader: false,
  async headers() {
    return ["/dashboard/:path*", "/login/:path*", "/staff/:path*", "/enquire/:path*", "/post-property/:path*", "/api/:path*"].map(source => ({
      source,
      headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }]
    }));
  } };
export default nextConfig;
