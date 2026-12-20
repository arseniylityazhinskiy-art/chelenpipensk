import "server-only";
import { getCurrentPlayer, type CurrentPlayer } from "@/lib/auth/session";
import { hasTrustedOrigin } from "@/lib/auth/origin";
import { isJsonObject, readJsonBody } from "@/lib/http/json-body";
import { BattleError, type BattleErrorCode } from "./service";

/**
 * Общая обвязка боевых маршрутов: одинаковые JSON-ответы, коды состояния и
 * проверки Origin/сессии. Игровая логика живёт в lib/battle/service.ts.
 */

const NO_STORE_HEADERS = { "Cache-Control": "no-store" } as const;

const ERROR_STATUS: Record<BattleErrorCode, number> = {
  "not-found": 404,
  "no-waiting-battle": 404,
  "not-a-participant": 403,
  "in-progress": 409,
  "not-started": 409,
  finished: 409,
  expired: 409,
  "not-your-turn": 409,
  "stale-turn": 409,
  "invalid-move": 400,
  "invalid-team": 400,
  "invalid-mode": 400,
  "invalid-request": 400,
};

const ERROR_MESSAGE: Record<BattleErrorCode, string> = {
  "not-found": "Battle not found.",
  "no-waiting-battle": "No opponent is waiting for a battle.",
  "not-a-participant": "You are not a participant of this battle.",
  "in-progress": "You already have an unfinished battle.",
  "not-started": "The battle has not started yet.",
  finished: "The battle is already over.",
  expired: "The battle has expired.",
  "not-your-turn": "It is not your turn.",
  "stale-turn": "The battle has moved on. Reload the state.",
  "invalid-move": "This move is not available.",
  "invalid-team": "The team is not valid.",
  "invalid-mode": "Unknown battle mode.",
  "invalid-request": "The request is not valid.",
};

export function battleJson(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: NO_STORE_HEADERS });
}

/** Единый ответ на игровые ошибки; непредвиденные не раскрывают деталей. */
export function battleFailure(error: unknown): Response {
  if (error instanceof BattleError) {
    return battleJson(
      { error: ERROR_MESSAGE[error.code], code: error.code, ...error.details },
      ERROR_STATUS[error.code],
    );
  }
  return battleJson({ error: "Battle is temporarily unavailable." }, 500);
}

export type BattleBodyResult =
  | { ok: true; body: Record<string, unknown> }
  | { ok: false; response: Response };

export async function readBattleBody(request: Request): Promise<BattleBodyResult> {
  const parsed = await readJsonBody(request);
  if (!parsed.ok) return { ok: false, response: battleJson({ error: parsed.error }, parsed.status) };
  if (!isJsonObject(parsed.body)) return { ok: false, response: battleJson({ error: "Invalid request body." }, 400) };
  return { ok: true, body: parsed.body };
}

/** POST-запросы принимаются только с доверенного Origin (как остальные игровые API). */
export function ensureTrustedOrigin(request: Request): Response | null {
  return hasTrustedOrigin(request) ? null : battleJson({ error: "Forbidden." }, 403);
}

export async function currentPlayerOrResponse(): Promise<CurrentPlayer | Response> {
  try {
    const player = await getCurrentPlayer();
    return player ?? battleJson({ error: "Unauthorized." }, 401);
  } catch {
    return battleJson({ error: "Authentication is temporarily unavailable." }, 503);
  }
}
