import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  typescript: {
    //!! ignoreBuildErrors: true,
  },
  async rewrites() {
    return [
      {
        source: "/v1/:path*",
        destination: `${process.env.NEXT_PUBLIC_BACKEND_URL}/v1/:path*`,
      },
    ];
  },
};

export default nextConfig;
