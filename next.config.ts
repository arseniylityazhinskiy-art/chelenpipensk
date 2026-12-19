import type { NextConfig } from "next";
const nextConfig: NextConfig = {
  // Next dev protects internal assets and HMR from untrusted cross-origin hosts.
  // This exact hostname is the project's HTTPS tunnel used to open the Mini App.
  allowedDevOrigins: ["yin-onscreen-blinked.ngrok-free.dev"],
};
export default nextConfig;
