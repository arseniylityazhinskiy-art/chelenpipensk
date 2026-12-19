import { cookies } from "next/headers";
import { getPool } from "@/lib/db";
import { hasTrustedOrigin } from "@/lib/auth/origin";
import {
  getSessionCookieName,
  getSessionCookieOptions,
  revokeSessionToken,
} from "@/lib/auth/session";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!hasTrustedOrigin(request)) {
    return Response.json({ error: "Forbidden." }, { status: 403, headers: { "Cache-Control": "no-store" } });
  }

  const cookieStore = await cookies();
  const token = cookieStore.get(getSessionCookieName())?.value;

  try {
    if (token) await revokeSessionToken(getPool(), token);
    cookieStore.set(getSessionCookieName(), "", {
      ...getSessionCookieOptions(),
      maxAge: 0,
      expires: new Date(0),
    });

    return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    cookieStore.set(getSessionCookieName(), "", {
      ...getSessionCookieOptions(),
      maxAge: 0,
      expires: new Date(0),
    });
    return Response.json(
      { error: "Logout could not be completed." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
