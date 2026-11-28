import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Build a replacement separately before switching the local server.
  distDir: process.env.WECHAT_RADAR_BUILD_DIR || '.next',
};

export default nextConfig;
