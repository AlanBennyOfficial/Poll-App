import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Allows any device on your local Wi-Fi to connect to the dev server
  allowedDevOrigins: [".*"],
};

export default nextConfig;
