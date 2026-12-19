import { getCurrentPlayer } from "@/lib/auth/session";
import { hasTrustedOrigin } from "@/lib/auth/origin";
import { openPackForPlayer } from "@/lib/game/packs";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!hasTrustedOrigin(request)) return Response.json({ error: "Forbidden." }, { status: 403, headers: { "Cache-Control": "no-store" } });
  let player;
  try { player = await getCurrentPlayer(); } catch {
    return Response.json({ error: "Authentication is temporarily unavailable." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
  if (!player) return Response.json({ error: "Unauthorized." }, { status: 401, headers: { "Cache-Control": "no-store" } });

  let body: unknown;
  try { body = await request.json(); } catch {
    return Response.json({ error: "Invalid request body." }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }
  const requestId = body && typeof body === "object" && !Array.isArray(body)
    ? (body as { requestId?: unknown }).requestId
    : undefined;
  if (typeof requestId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId)) {
    return Response.json({ error: "A valid requestId is required." }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }

  try {
    const result = await openPackForPlayer(player.id, requestId);
    if (!result) return Response.json({ error: "No packs are available." }, { status: 409, headers: { "Cache-Control": "no-store" } });
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "Pack could not be opened." }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
