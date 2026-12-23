import { randomInt } from "node:crypto";
import type { Pool } from "pg";
import catalog from "@/lib/catalog.json";
import type { CurrentPlayer } from "@/lib/auth/session";

export const CATALOG_VERSION = catalog.version;

type Queryable = Pick<Pool, "query">;

/** Создаёт изолированного игрока с уникальным telegram_id. */
export async function createPlayer(
  queryable: Queryable,
  displayName = "Integration Test",
): Promise<CurrentPlayer> {
  // randomInt допускает диапазон не шире 2^48; этого достаточно для уникальности.
  const telegramId = String(randomInt(1, 2 ** 48));
  const result = await queryable.query<CurrentPlayer>(
    `INSERT INTO public.players (telegram_id, username, display_name, avatar_url)
     VALUES ($1, $2, $3, $4)
     RETURNING id::text AS id,
               telegram_id::text AS "telegramId",
               display_name AS "displayName",
               username,
               avatar_url AS "avatarUrl",
               xp`,
    [telegramId, `it_${telegramId}`, displayName, null],
  );

  const player = result.rows[0];
  if (!player) throw new Error("Игрок не создан.");
  return player;
}

export async function setPackCount(
  queryable: Queryable,
  playerId: string,
  packCount: number,
): Promise<void> {
  await queryable.query(
    `INSERT INTO public.player_wallets (player_id, pack_count)
     VALUES ($1, $2)
     ON CONFLICT (player_id) DO UPDATE SET pack_count = EXCLUDED.pack_count, updated_at = now()`,
    [playerId, packCount],
  );
}

export async function getPackCount(queryable: Queryable, playerId: string): Promise<number> {
  const result = await queryable.query<{ packCount: number }>(
    `SELECT pack_count AS "packCount" FROM public.player_wallets WHERE player_id = $1`,
    [playerId],
  );
  return Number(result.rows[0]?.packCount ?? 0);
}

export async function grantCard(
  queryable: Queryable,
  playerId: string,
  cardId: string,
  quantity = 1,
): Promise<void> {
  await queryable.query(
    `INSERT INTO public.player_collection (player_id, catalog_version, card_id, quantity)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (player_id, catalog_version, card_id)
     DO UPDATE SET quantity = EXCLUDED.quantity, updated_at = now()`,
    [playerId, CATALOG_VERSION, cardId, quantity],
  );
}

export async function getOwnedQuantity(
  queryable: Queryable,
  playerId: string,
  cardId: string,
): Promise<number> {
  const result = await queryable.query<{ quantity: number }>(
    `SELECT quantity FROM public.player_collection
      WHERE player_id = $1 AND catalog_version = $2 AND card_id = $3`,
    [playerId, CATALOG_VERSION, cardId],
  );
  return Number(result.rows[0]?.quantity ?? 0);
}

export async function countRows(
  queryable: Queryable,
  table: "pack_openings" | "pack_transactions",
  playerId: string,
): Promise<number> {
  const result = await queryable.query<{ count: string }>(
    `SELECT count(*)::text AS count FROM public.${table} WHERE player_id = $1`,
    [playerId],
  );
  return Number(result.rows[0]?.count ?? 0);
}
