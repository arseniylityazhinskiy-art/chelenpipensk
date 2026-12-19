import { getCurrentPlayer } from "@/lib/auth/session";
import { checkPackOpenRateLimit } from "@/lib/rate-limit/pack-open";
import { hasTrustedOrigin } from "@/lib/auth/origin";
import { isJsonObject, readJsonBody } from "@/lib/http/json-body";
import { PackOpeningError, openPackForPlayer } from "@/lib/game/packs";

export const runtime = "nodejs";

const REQUEST_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function errorResponse(status: number, error: string) {
  return Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  if (!hasTrustedOrigin(request)) return errorResponse(403, "Forbidden.");

  let player;
  try { player = await getCurrentPlayer(); } catch {
    return errorResponse(503, "Authentication is temporarily unavailable.");
  }
  if (!player) return errorResponse(401, "Unauthorized.");

  try {
    const rateLimit = await checkPackOpenRateLimit(player.id);
    if (!rateLimit.allowed) {
      return Response.json(
        { error: "Too many pack opening requests." },
        {
          status: 429,
          headers: {
            "Cache-Control": "no-store",
            "Retry-After": String(rateLimit.retryAfterSeconds),
          },
        },
      );
    }
  } catch {
    return errorResponse(503, "Pack opening is temporarily unavailable.");
  }

  const parsedBody = await readJsonBody(request);
  if (!parsedBody.ok) return errorResponse(parsedBody.status, parsedBody.error);

  const requestId = isJsonObject(parsedBody.body) ? parsedBody.body.requestId : undefined;
  if (typeof requestId !== "string" || !REQUEST_ID_PATTERN.test(requestId)) {
    return errorResponse(400, "A valid requestId is required.");
  }

  try {
    const result = await openPackForPlayer(player.id, requestId);
    if (!result) return errorResponse(409, "No packs are available.");
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof PackOpeningError) {
      return Response.json(
        { error: "Request ID is reserved.", code: error.code },
        { status: 409, headers: { "Cache-Control": "no-store" } },
      );
    }
    return errorResponse(500, "Pack could not be opened.");
  }
}
