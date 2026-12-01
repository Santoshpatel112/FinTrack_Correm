import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  transpilePackages: ["@fintrack/shared-contracts"],
};

export default nextConfig;
