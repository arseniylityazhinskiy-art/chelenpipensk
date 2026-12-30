import { getCurrentPlayer } from "@/lib/auth/session";
import { hasTrustedOrigin } from "@/lib/auth/origin";
import { getPool } from "@/lib/db";
import { CraftError, craftCard } from "@/lib/game/craft";
import { isJsonObject, readJsonBody } from "@/lib/http/json-body";
import { consumeRateLimit } from "@/lib/rate-limit/core";
import { getRateLimitSecret } from "@/lib/rate-limit/pack-open";

export const runtime = "nodejs";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const headers = { "Cache-Control": "no-store" };
function fail(status: number, code: string) {
  return Response.json({ code }, { status, headers });
}

export async function POST(request: Request) {
  if (!hasTrustedOrigin(request)) return fail(403, "forbidden");
  try {
    const player = await getCurrentPlayer();
    if (!player) return fail(401, "unauthorized");
    const secret = getRateLimitSecret();
    if (!secret) return fail(503, "unavailable");
    const limit = await consumeRateLimit(getPool(), {
      secret, subject: `player-id:${player.id}`,
      policy: { scope: "card-craft", maxRequests: 60, windowSeconds: 600 },
    });
    if (!limit.allowed) return Response.json({ code: "rate-limit" }, {
      status: 429, headers: { ...headers, "Retry-After": String(limit.retryAfterSeconds) },
    });
    const parsed = await readJsonBody(request);
    if (!parsed.ok) return fail(parsed.status, "invalid-body");
    if (!isJsonObject(parsed.body)) return fail(400, "invalid-body");
    const { requestId, cardId } = parsed.body;
    if (typeof requestId !== "string" || !uuid.test(requestId) ||
        typeof cardId !== "string" || !/^C[0-9]{3}$/.test(cardId) || Object.keys(parsed.body).length !== 2) {
      return fail(400, "invalid-body");
    }
    return Response.json(await craftCard(player.id, cardId, requestId), { headers });
  } catch (error) {
    if (error instanceof CraftError) return fail(error.code === "invalid-card" ? 400 : 409, error.code);
    return fail(503, "unavailable");
  }
}
