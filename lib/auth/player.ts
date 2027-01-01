import "server-only";
import { grantLevels } from "@/lib/game/level-grants";
import type { Pool, PoolClient } from "pg";
import { getPool } from "@/lib/db";
import { createSession, type CurrentPlayer } from "@/lib/auth/session";
import type { TelegramPlayerIdentity } from "@/lib/auth/telegram-init-data";
import { ensureStarterPacks } from "@/lib/game/starter-packs";

type PlayerQueryRow = CurrentPlayer;

export async function createOrUpdatePlayerAndSession(
  identity: TelegramPlayerIdentity,
  pool: Pool = getPool(),
  now = new Date(),
): Promise<{ player: CurrentPlayer; token: string; expiresAt: Date }> {
  const client: PoolClient = await pool.connect();

  try {
    await client.query("BEGIN");
    const result = await client.query<PlayerQueryRow>(
      `INSERT INTO public.players (telegram_id, username, display_name, avatar_url)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (telegram_id) DO UPDATE
         SET username = EXCLUDED.username,
             display_name = EXCLUDED.display_name,
             avatar_url = EXCLUDED.avatar_url,
             updated_at = now()
       RETURNING id::text AS id,
                 telegram_id::text AS "telegramId",
                 display_name AS "displayName",
                 username,
                 avatar_url AS "avatarUrl",
                 xp`,
      [identity.telegramId, identity.username, identity.displayName, identity.avatarUrl],
    );
    const player = result.rows[0];

    if (!player) throw new Error("Player upsert returned no row.");

    // Existing wallets, including empty ones, are never replenished on login.
    await ensureStarterPacks(client, player.id);

    await grantLevels(client, player.id, player.xp);
    const session = await createSession(client, player.id, now);
    await client.query("COMMIT");

    return { player, ...session };
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // Preserve the original database error without logging connection details.
    }
    throw error;
  } finally {
    client.release();
  }
}
