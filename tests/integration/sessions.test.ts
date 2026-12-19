import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { getPool } from "@/lib/db";
import {
  createSession,
  findPlayerBySessionToken,
  hashSessionToken,
  revokeSessionToken,
  SESSION_TTL_SECONDS,
  isValidSessionToken,
} from "@/lib/auth/session";
import { createPlayer } from "./harness/fixtures";

/** Токен того же формата, что выдаёт createSession: 32 байта в base64url. */
function sessionTokenForTests(): string {
  const token = createHash("sha256").update("integration-test-session").digest("base64url");
  if (!isValidSessionToken(token)) throw new Error("Тестовый токен не соответствует формату сессии.");
  return token;
}

describe("сессии на реальной базе", () => {
  it("хранит только хеш токена и находит игрока по валидной сессии", async () => {
    const pool = getPool();
    const player = await createPlayer(pool);

    const session = await createSession(pool, player.id);
    const stored = await pool.query<{ tokenHash: Buffer }>(
      `SELECT token_hash AS "tokenHash" FROM public.player_sessions WHERE player_id = $1`,
      [player.id],
    );

    expect(stored.rows).toHaveLength(1);
    expect(Buffer.compare(stored.rows[0]!.tokenHash, hashSessionToken(session.token))).toBe(0);
    expect(stored.rows[0]!.tokenHash.toString("hex")).not.toBe(session.token);

    const found = await findPlayerBySessionToken(pool, session.token);
    expect(found?.id).toBe(player.id);
    expect(found?.telegramId).toBe(player.telegramId);
    expect(session.expiresAt.getTime()).toBeGreaterThan(Date.now() + (SESSION_TTL_SECONDS - 60) * 1000);
  });

  it("перестаёт находить игрока после отзыва токена", async () => {
    const pool = getPool();
    const player = await createPlayer(pool);
    const session = await createSession(pool, player.id);

    await revokeSessionToken(pool, session.token);
    await revokeSessionToken(pool, session.token);

    expect(await findPlayerBySessionToken(pool, session.token)).toBeNull();
    const revoked = await pool.query<{ revoked: boolean }>(
      `SELECT revoked_at IS NOT NULL AS revoked FROM public.player_sessions WHERE player_id = $1`,
      [player.id],
    );
    expect(revoked.rows[0]?.revoked).toBe(true);
  });

  it("игнорирует истёкшую сессию", async () => {
    const pool = getPool();
    const player = await createPlayer(pool);
    const token = sessionTokenForTests();

    await pool.query(
      `INSERT INTO public.player_sessions (player_id, token_hash, expires_at, created_at)
       VALUES ($1, $2, now() - interval '1 day', now() - interval '2 days')`,
      [player.id, hashSessionToken(token)],
    );

    expect(await findPlayerBySessionToken(pool, token)).toBeNull();
  });
});
