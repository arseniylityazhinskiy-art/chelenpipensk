import "server-only";

export function hasTrustedOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;

  const configuredOrigin = process.env.APP_ORIGIN;
  const isProduction = process.env.NODE_ENV === "production";
  const trustedOrigins = new Set<string>();
  if (configuredOrigin) trustedOrigins.add(configuredOrigin);
  else if (!isProduction) trustedOrigins.add("http://localhost:3000");

  if (!isProduction) {
    trustedOrigins.add("http://localhost:3000");
    trustedOrigins.add("https://yin-onscreen-blinked.ngrok-free.dev");
  }

  try {
    const parsedOrigin = new URL(origin);
    for (const trustedOrigin of trustedOrigins) {
      const parsedExpected = new URL(trustedOrigin);
      if (parsedExpected.origin !== parsedOrigin.origin) continue;
      if (isProduction && parsedExpected.protocol !== "https:") continue;
      return true;
    }
    return false;
  } catch {
    return false;
  }
}
