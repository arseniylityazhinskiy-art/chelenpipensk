import type { NextConfig } from "next";
import { devOriginHosts } from "./lib/config/dev-origins";

const isProduction = process.env.NODE_ENV === "production";

const nextConfig: NextConfig = {
  // Разрешённые dev-хосты берутся из того же ALLOWED_DEV_ORIGINS, что проверяет
  // lib/auth/origin.ts, поэтому список приложения и настройка Next.js не расходятся.
  // В production блок не задаётся: сторонние dev-origins запрещены.
  ...(isProduction
    ? {}
    : { allowedDevOrigins: devOriginHosts(process.env.ALLOWED_DEV_ORIGINS) }),
};

export default nextConfig;
