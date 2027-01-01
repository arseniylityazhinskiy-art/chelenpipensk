import "server-only";
import { grantLevels } from "@/lib/game/level-grants";
import type { Pool, PoolClient, QueryResultRow } from "pg";
import catalog from "@/lib/catalog.json";
import { getPool } from "@/lib/db";
import type { CurrentPlayer } from "@/lib/auth/session";
import { choosePackCard, type PackCard } from "@/lib/game/pack-reward";
import { STARTER_GRANT_REQUEST_ID, ensureStarterPacks } from "@/lib/game/starter-packs";

export const CATALOG_VERSION = "1.6";
export const STARTER_PACKS = 20;

export type OwnedCard = PackCard & { restRemaining: number; quantity: number; discovered: boolean };
export type GameProfile = {
  player: Pick<CurrentPlayer, "telegramId" | "displayName" | "username" | "avatarUrl" | "xp">;
  packCount: number;
  collection: { totalCards: number; uniqueCards: number; progress: number; cards: OwnedCard[] };
};

type CollectionRow = QueryResultRow & { cardId: string; restRemaining: number; quantity: number };
type WalletRow = QueryResultRow & { packCount: number };

export async function getGameProfile(player: CurrentPlayer, pool: Pick<Pool, "query"> = getPool()): Promise<GameProfile> {
  await ensureStarterPacks(pool as PoolClient, player.id);
  await grantLevels(pool, player.id, player.xp);
  const [walletResult, collectionResult] = await Promise.all([
    pool.query<WalletRow>(
      `SELECT pack_count AS "packCount" FROM public.player_wallets WHERE player_id = $1`,
      [player.id],
    ),
    pool.query<CollectionRow>(
      `SELECT card_id AS "cardId", quantity, rest_remaining AS "restRemaining"
         FROM public.player_collection
        WHERE player_id = $1 AND catalog_version = $2
       UNION ALL
       SELECT DISTINCT o.card_id, 0, 0 FROM public.pack_openings o
        WHERE o.player_id=$1 AND o.catalog_version IN ('1.5', $2)
          AND NOT EXISTS (SELECT FROM public.player_collection c
             WHERE c.player_id=$1 AND c.catalog_version=$2 AND c.card_id=o.card_id)`,
      [player.id, CATALOG_VERSION],
    ),
  ]);
  const quantities = new Map(collectionResult.rows.map((row) => [row.cardId, row]));
  const cards: OwnedCard[] = catalog.cards.map((card) => ({
    ...card,
    quantity: Number(quantities.get(card.id)?.quantity ?? 0),
    restRemaining: quantities.get(card.id)?.restRemaining ?? 0,
    discovered: quantities.has(card.id),
  }));
  const totalCards = cards.reduce((sum, card) => sum + card.quantity, 0);
  const uniqueCards = cards.filter((card) => card.quantity > 0).length;

  return {
    player: {
      telegramId: player.telegramId,
      displayName: player.displayName,
      username: player.username,
      avatarUrl: player.avatarUrl,
      xp: player.xp,
    },
    packCount: Number(walletResult.rows[0]?.packCount ?? 0),
    collection: { totalCards, uniqueCards, progress: cards.filter(card => card.discovered).length, cards },
  };
}

export type OpenPackResult = { card: PackCard; packCount: number; replayed: boolean };

export type PackOpeningErrorCode = "reserved-request-id";

/** Ошибка открытия набора, которую маршрут переводит в предсказуемый HTTP-ответ. */
export class PackOpeningError extends Error {
  readonly code: PackOpeningErrorCode;

  constructor(code: PackOpeningErrorCode) {
    super(code);
    this.name = "PackOpeningError";
    this.code = code;
  }
}

type OpeningRow = QueryResultRow & { cardId: string };

export async function openPackForPlayer(
  playerId: string,
  requestId: string,
  pool: Pool = getPool(),
  pickCard: () => PackCard = () => choosePackCard(),
): Promise<OpenPackResult | null> {
  // Резервный идентификатор стартового гранта нельзя использовать для открытия:
  // он уже занят в журнале и приводил к нарушению уникальности внутри транзакции.
  if (requestId === STARTER_GRANT_REQUEST_ID) {
    throw new PackOpeningError("reserved-request-id");
  }

  const client: PoolClient = await pool.connect();
  try {
    await client.query("BEGIN");
    const wallet = await client.query<WalletRow>(
      `SELECT pack_count AS "packCount" FROM public.player_wallets WHERE player_id = $1 FOR UPDATE`,
      [playerId],
    );
    if (!wallet.rows[0]) throw new Error("Player wallet is unavailable.");

    const prior = await client.query<OpeningRow>(
      `SELECT card_id AS "cardId" FROM public.pack_openings WHERE player_id = $1 AND request_id = $2`,
      [playerId, requestId],
    );
    if (prior.rows[0]) {
      const card = catalog.cards.find((entry) => entry.id === prior.rows[0].cardId);
      if (!card) throw new Error("Stored pack result is not present in the catalog.");
      await client.query("COMMIT");
      return { card, packCount: Number(wallet.rows[0].packCount), replayed: true };
    }

    if (Number(wallet.rows[0].packCount) < 1) {
      await client.query("ROLLBACK");
      return null;
    }
    const card = pickCard();
    await client.query(
      `UPDATE public.player_wallets
          SET pack_count = pack_count - 1, updated_at = now()
        WHERE player_id = $1 AND pack_count > 0`,
      [playerId],
    );
    await client.query(
      `INSERT INTO public.player_collection AS owned (player_id, catalog_version, card_id, quantity)
       VALUES ($1, $2, $3, 1)
       ON CONFLICT (player_id, catalog_version, card_id)
       DO UPDATE SET quantity = owned.quantity + 1, updated_at = now()`,
      [playerId, CATALOG_VERSION, card.id],
    );
    await client.query(
      `INSERT INTO public.pack_openings (player_id, request_id, catalog_version, card_id)
       VALUES ($1, $2, $3, $4)`,
      [playerId, requestId, CATALOG_VERSION, card.id],
    );
    await client.query(
      `INSERT INTO public.pack_transactions (player_id, request_id, kind, amount)
       VALUES ($1, $2, 'open', -1)`,
      [playerId, requestId],
    );
    await client.query("COMMIT");
    return { card, packCount: Number(wallet.rows[0].packCount) - 1, replayed: false };
  } catch (error) {
    try { await client.query("ROLLBACK"); } catch { /* Preserve original failure. */ }
    throw error;
  } finally {
    client.release();
  }
}
