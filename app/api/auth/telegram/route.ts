import { cookies } from "next/headers";
import { getPool } from "@/lib/db";
import { createOrUpdatePlayerAndSession } from "@/lib/auth/player";
import { hasTrustedOrigin } from "@/lib/auth/origin";
import { getSessionCookieName, getSessionCookieOptions } from "@/lib/auth/session";
import { checkAuthRateLimit } from "@/lib/auth/rate-limit";
import {
  TELEGRAM_INIT_DATA_ERROR_MESSAGES,
  type TelegramAuthErrorCode,
} from "@/lib/auth/telegram-auth-errors";
import { TelegramInitDataError, verifyTelegramInitData } from "@/lib/auth/telegram-init-data";

export const runtime = "nodejs";
const MAX_REQUEST_BODY_LENGTH = 20_000;

type ErrorResponseOptions = { code?: TelegramAuthErrorCode; headers?: HeadersInit };

function errorResponse(message: string, status: number, options: ErrorResponseOptions = {}) {
  return Response.json(
    { error: message, ...(options.code ? { code: options.code } : {}) },
    {
      status,
      headers: { "Cache-Control": "no-store", ...options.headers },
    },
  );
}

export async function POST(request: Request) {
  if (!hasTrustedOrigin(request)) return errorResponse("Forbidden.", 403);

  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  if (!botToken) return errorResponse("Telegram authentication is not configured.", 503);

  let pool: ReturnType<typeof getPool>;
  try {
    pool = getPool();
    const rateLimit = await checkAuthRateLimit(pool, request, botToken);
    if (!rateLimit.allowed) {
      return errorResponse("Too many authentication attempts.", 429, {
        headers: { "Retry-After": String(rateLimit.retryAfterSeconds) },
      });
    }
  } catch {
    return errorResponse("Authentication is temporarily unavailable.", 503);
  }

  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") {
    return errorResponse("Expected a JSON request.", 415);
  }

  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > MAX_REQUEST_BODY_LENGTH) {
    return errorResponse("Request body is too large.", 413);
  }

  let body: unknown;
  try {
    const rawBody = await request.text();
    if (rawBody.length > MAX_REQUEST_BODY_LENGTH) {
      return errorResponse("Request body is too large.", 413);
    }
    body = JSON.parse(rawBody);
  } catch {
    return errorResponse("Invalid request body.", 400);
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return errorResponse("Invalid request body.", 400);
  }

  const initData = (body as { initData?: unknown }).initData;
  if (typeof initData !== "string" || !initData.trim()) {
    return errorResponse(TELEGRAM_INIT_DATA_ERROR_MESSAGES.init_data_missing, 401, {
      code: "init_data_missing",
    });
  }

  try {
    const identity = verifyTelegramInitData(initData, botToken);
    let identityRateLimit: Awaited<ReturnType<typeof checkAuthRateLimit>>;
    try {
      identityRateLimit = await checkAuthRateLimit(pool, request, botToken, identity.telegramId);
    } catch {
      return errorResponse("Authentication is temporarily unavailable.", 503);
    }
    if (!identityRateLimit.allowed) {
      return errorResponse("Too many authentication attempts.", 429, {
        headers: { "Retry-After": String(identityRateLimit.retryAfterSeconds) },
      });
    }
    const authenticated = await createOrUpdatePlayerAndSession(identity, pool);
    const cookieStore = await cookies();

    cookieStore.set(getSessionCookieName(), authenticated.token, {
      ...getSessionCookieOptions(),
      expires: authenticated.expiresAt,
    });

    return Response.json(
      { player: toPublicPlayer(authenticated.player) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (error instanceof TelegramInitDataError) {
      return errorResponse(TELEGRAM_INIT_DATA_ERROR_MESSAGES[error.code], 401, { code: error.code });
    }

    return errorResponse("Authentication could not be completed.", 500);
  }
}

function toPublicPlayer(player: Awaited<ReturnType<typeof createOrUpdatePlayerAndSession>>["player"]) {
  return {
    telegramId: player.telegramId,
    displayName: player.displayName,
    username: player.username,
    avatarUrl: player.avatarUrl,
    xp: player.xp,
  };
}
