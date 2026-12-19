import "server-only";
import type { Pool } from "pg";
import { getPool } from "@/lib/db";
import {
  PACK_OPEN_RATE_LIMIT_POLICY,
  consumeRateLimit,
  type RateLimitDecision,
} from "@/lib/rate-limit/core";

/**
 * Лимит открытия наборов: 60 запросов за 10 минут на игрока.
 *
 * Субъект — серверный `player.id` из проверенной сессии, а не значение из
 * запроса. Проверка выполняется после аутентификации и до игровой логики,
 * поэтому отказ не списывает наборы и не меняет игровые данные.
 */

export function getRateLimitSecret(env: NodeJS.ProcessEnv = process.env): string | null {
  const secret = env.TELEGRAM_BOT_TOKEN?.trim();
  return secret ? secret : null;
}

export async function checkPackOpenRateLimit(
  playerId: string,
  pool: Pick<Pool, "query"> = getPool(),
  secret: string | null = getRateLimitSecret(),
): Promise<RateLimitDecision> {
  if (!secret) throw new Error("Rate limit secret is not configured.");

  return consumeRateLimit(pool, {
    secret,
    policy: PACK_OPEN_RATE_LIMIT_POLICY,
    subject: `player-id:${playerId}`,
  });
}
