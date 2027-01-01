import "server-only";
import type { Pool, PoolClient, QueryResultRow } from "pg";
import catalog from "@/lib/catalog.json";
import { getPool } from "@/lib/db";
import type { CurrentPlayer } from "@/lib/auth/session";
import {
  DECK_MAXIMUM_SIZE,
  DECK_MINIMUM_SIZE,
  getDeckAddFailure,
  isDeckReady,
  type DeckCardIdentity,
} from "@/lib/game/deck-rules";

export { DECK_MINIMUM_SIZE, DECK_MAXIMUM_SIZE };
export type CatalogCard = (typeof catalog.cards)[number];
export type DeckEntry = CatalogCard & { position: number; ownedQuantity: number; restRemaining: number };
export type PlayerDeck = {
  deckId: string;
  catalogVersion: string;
  count: number;
  minimumSize: number;
  maximumSize: number;
  isReady: boolean;
  cards: DeckEntry[];
  collection: (CatalogCard & { quantity: number; restRemaining: number })[];
};

type DeckRow = QueryResultRow & { id: string; catalogVersion: string };
type DeckCardRow = QueryResultRow & { cardId: string; position: number; quantity: number; restRemaining: number };
type OwnedRow = QueryResultRow & { cardId: string; quantity: number; restRemaining: number };

export class DeckOperationError extends Error {
  constructor(
    readonly code:
      | "invalid-card"
      | "not-owned"
      | "character-limit"
      | "rarity-limit"
      | "deck-full"
      | "not-in-deck"
      | "catalog-mismatch",
  ) {
    super(code);
  }
}

function identity(card: CatalogCard): DeckCardIdentity {
  return { cardId: card.id, characterId: card.characterId, rarity: card.rarity };
}

async function ensureDeck(queryable: Pick<PoolClient, "query">, playerId: string): Promise<DeckRow> {
  await queryable.query(
    `INSERT INTO public.player_decks (player_id, catalog_version)
     VALUES ($1, $2) ON CONFLICT (player_id) DO NOTHING`,
    [playerId, catalog.version],
  );
  const result = await queryable.query<DeckRow>(
    `SELECT id::text AS id, catalog_version AS "catalogVersion"
       FROM public.player_decks WHERE player_id = $1`,
    [playerId],
  );
  const deck = result.rows[0];
  if (!deck) throw new Error("Player deck is unavailable.");
  if (deck.catalogVersion !== catalog.version) throw new DeckOperationError("catalog-mismatch");
  return deck;
}

export async function getPlayerDeck(
  player: CurrentPlayer,
  pool: Pick<Pool, "query"> = getPool(),
): Promise<PlayerDeck> {
  const deck = await ensureDeck(pool as PoolClient, player.id);
  const [deckCards, collection] = await Promise.all([
    pool.query<DeckCardRow>(
      `SELECT dc.card_id AS "cardId", dc.position,
              pc.quantity, pc.rest_remaining AS "restRemaining"
         FROM public.player_deck_cards AS dc
         JOIN public.player_decks AS d ON d.id = dc.deck_id
         LEFT JOIN public.player_collection AS pc
           ON pc.player_id = d.player_id
          AND pc.catalog_version = d.catalog_version
          AND pc.card_id = dc.card_id
        WHERE d.id = $1 AND pc.quantity > 0
        ORDER BY dc.position`,
      [deck.id],
    ),
    pool.query<OwnedRow>(
      `SELECT card_id AS "cardId", quantity, rest_remaining AS "restRemaining"
         FROM public.player_collection
        WHERE player_id = $1 AND catalog_version = $2 AND quantity > 0`,
      [player.id, catalog.version],
    ),
  ]);
  const entries = deckCards.rows.map((row) => {
    const card = catalog.cards.find((entry) => entry.id === row.cardId);
    if (!card) throw new Error("Deck contains a card outside the approved catalog.");
    return { ...card, position: Number(row.position), ownedQuantity: Number(row.quantity), restRemaining: row.restRemaining };
  });
  const owned = new Map(collection.rows.map((row) => [row.cardId, row]));
  return {
    deckId: deck.id,
    catalogVersion: deck.catalogVersion,
    count: entries.length,
    minimumSize: DECK_MINIMUM_SIZE,
    maximumSize: DECK_MAXIMUM_SIZE,
    isReady: isDeckReady(entries.length),
    cards: entries,
    collection: catalog.cards
      .filter((card) => owned.has(card.id))
      .map((card) => ({ ...card, quantity: Number(owned.get(card.id)!.quantity), restRemaining: owned.get(card.id)!.restRemaining })),
  };
}

export async function addCardToDeck(
  playerId: string,
  cardId: string,
  pool: Pool = getPool(),
): Promise<void> {
  const candidate = catalog.cards.find((card) => card.id === cardId);
  if (!candidate) throw new DeckOperationError("invalid-card");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // Serialize first-ever deck creation with crafting even before a deck row exists.
    await client.query("SELECT id FROM public.players WHERE id=$1 FOR NO KEY UPDATE", [playerId]);
    await ensureDeck(client, playerId);
    const lockedDeck = await client.query<DeckRow>(
      `SELECT id::text AS id, catalog_version AS "catalogVersion"
         FROM public.player_decks WHERE player_id = $1 FOR UPDATE`,
      [playerId],
    );
    const deck = lockedDeck.rows[0];
    if (!deck) throw new Error("Player deck is unavailable.");
    if (deck.catalogVersion !== catalog.version) throw new DeckOperationError("catalog-mismatch");

    const ownership = await client.query<OwnedRow>(
      `SELECT card_id AS "cardId", quantity FROM public.player_collection
        WHERE player_id = $1 AND catalog_version = $2 AND card_id = $3 FOR UPDATE`,
      [playerId, deck.catalogVersion, candidate.id],
    );
    const currentRows = await client.query<QueryResultRow & { cardId: string }>(
      `SELECT card_id AS "cardId" FROM public.player_deck_cards WHERE deck_id = $1`,
      [deck.id],
    );
    const currentCards = currentRows.rows.map(({ cardId: currentCardId }) => {
      const current = catalog.cards.find((entry) => entry.id === currentCardId);
      if (!current) throw new Error("Deck contains a card outside the approved catalog.");
      return identity(current);
    });
    const failure = getDeckAddFailure(identity(candidate), Number(ownership.rows[0]?.quantity ?? 0), currentCards);
    if (failure) throw new DeckOperationError(failure);

    const positionResult = await client.query<QueryResultRow & { position: number }>(
      `SELECT COALESCE(MAX(position), 0) + 1 AS position FROM public.player_deck_cards WHERE deck_id = $1`,
      [deck.id],
    );
    await client.query(
      `INSERT INTO public.player_deck_cards (deck_id, card_id, position)
       VALUES ($1, $2, $3)`,
      [deck.id, candidate.id, Number(positionResult.rows[0]?.position ?? 1)],
    );
    await client.query(`UPDATE public.player_decks SET updated_at = now() WHERE id = $1`, [deck.id]);
    await client.query("COMMIT");
  } catch (error) {
    try { await client.query("ROLLBACK"); } catch { /* Preserve original failure. */ }
    throw error;
  } finally {
    client.release();
  }
}

export async function removeCardFromDeck(playerId: string, cardId: string, pool: Pool = getPool()): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await ensureDeck(client, playerId);
    const lockedDeck = await client.query<DeckRow>(
      `SELECT id::text AS id, catalog_version AS "catalogVersion"
         FROM public.player_decks WHERE player_id = $1 FOR UPDATE`,
      [playerId],
    );
    const deck = lockedDeck.rows[0];
    if (!deck) throw new Error("Player deck is unavailable.");
    const deleted = await client.query(
      `DELETE FROM public.player_deck_cards WHERE deck_id = $1 AND card_id = $2 RETURNING card_id`,
      [deck.id, cardId],
    );
    if (deleted.rowCount !== 1) throw new DeckOperationError("not-in-deck");
    await client.query(`UPDATE public.player_decks SET updated_at = now() WHERE id = $1`, [deck.id]);
    await client.query("COMMIT");
  } catch (error) {
    try { await client.query("ROLLBACK"); } catch { /* Preserve original failure. */ }
    throw error;
  } finally {
    client.release();
  }
}
