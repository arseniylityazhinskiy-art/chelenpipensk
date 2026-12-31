import "server-only";
import { PVP_MIN_DECK_SIZE } from "@/lib/battle/service";
import { randomInt } from "node:crypto";
import type { Pool } from "pg";
import catalog from "@/lib/catalog.json";
import { getPool } from "@/lib/db";
import { craftCost, craftOptions } from "./craft-rules";

export class CraftError extends Error {
  constructor(readonly code: "invalid-card" | "insufficient" | "request-conflict") {
    super(code);
  }
}

export async function craftCard(playerId: string, cardId: string, requestId: string,
  pool: Pool = getPool(), draw: (size: number) => number = randomInt) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // Serialize crafts for one player, including retries with a different source.
    // NO KEY UPDATE is compatible with FK checks made by concurrent pack openings.
    const player = await client.query("SELECT id FROM public.players WHERE id=$1 FOR NO KEY UPDATE", [playerId]);
    if (!player.rowCount) throw new Error("Missing player");
    const prior = await client.query<{ source_id: string; reward_id: string }>(
      "SELECT source_id, reward_id FROM public.card_crafts WHERE player_id=$1 AND request_id=$2",
      [playerId, requestId],
    );
    if (prior.rows.length) {
      const record = prior.rows[0];
      if (record.source_id !== cardId) throw new CraftError("request-conflict");
      await client.query("COMMIT");
      return { cardId, rewardId: record.reward_id, replayed: true };
    }
    const candidates = craftOptions(cardId);
    if (!candidates.length) throw new CraftError("invalid-card");
    // Match deck editing lock order: deck first, inventory second.
    const deck = await client.query<{ id: string }>(
      "SELECT id FROM public.player_decks WHERE player_id=$1 AND catalog_version=$2 FOR UPDATE",
      [playerId, catalog.version],
    );
    // UPDATE locks the exact inventory row and rechecks quantity after a concurrent writer.
    const debit = await client.query(
      `UPDATE public.player_collection SET quantity=quantity-$4, updated_at=now()
       WHERE player_id=$1 AND catalog_version=$2 AND card_id=$3 AND quantity>=$4 RETURNING quantity`,
      [playerId, catalog.version, cardId, craftCost],
    );
    if (debit.rowCount !== 1) throw new CraftError("insufficient");
    if (debit.rows[0].quantity === 0) {
      if (deck.rows.length) {
        const deckId = deck.rows[0].id;
        const removed = await client.query(
          "DELETE FROM public.player_deck_cards WHERE deck_id=$1 AND card_id=$2", [deckId, cardId],
        );
        if (removed.rowCount) await client.query("UPDATE public.player_decks SET updated_at=now() WHERE id=$1", [deckId]);
      }
      // An unjoined challenge is not a formed battle. Serialize against joinBattle.
      await client.query(
        `UPDATE public.battle_sessions SET status='abandoned', finished_at=now(), updated_at=now()
         WHERE player_a=$1 AND status='waiting' AND mode='pvp'
           AND (team_a @> jsonb_build_array(jsonb_build_object('cardId',$2::text))
             OR (SELECT count(*) FROM public.player_deck_cards WHERE deck_id=$3) < $4)`,
        [playerId, cardId, deck.rows[0]?.id ?? null, PVP_MIN_DECK_SIZE],
      );
    }
    const rewardId = candidates[draw(candidates.length)].id;
    await client.query(
      `INSERT INTO public.player_collection AS held (player_id,catalog_version,card_id,quantity)
       VALUES ($1,$2,$3,1)
       ON CONFLICT (player_id,catalog_version,card_id)
       DO UPDATE SET quantity=held.quantity+1, updated_at=now()`,
      [playerId, catalog.version, rewardId],
    );
    await client.query(
      `INSERT INTO public.card_crafts (player_id,request_id,catalog_version,source_id,reward_id,spent,received)
       VALUES ($1,$2,$3,$4,$5,$6,1)`,
      [playerId, requestId, catalog.version, cardId, rewardId, craftCost],
    );
    await client.query("COMMIT");
    return { cardId, rewardId, replayed: false };
  } catch (error) {
    try { await client.query("ROLLBACK"); } catch { /* Preserve original failure. */ }
    throw error;
  } finally {
    client.release();
  }
}
