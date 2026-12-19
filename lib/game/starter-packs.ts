import "server-only";
import type { PoolClient } from "pg";

/**
 * Идентификатор разового стартового гранта в журнале `pack_transactions`.
 * Зарезервирован: уникальный индекс `pack_transactions_request_uq` не позволяет
 * использовать это значение для открытия набора, поэтому оно отклоняется до
 * начала транзакции (см. `openPackForPlayer`).
 */
export const STARTER_GRANT_REQUEST_ID = "00000000-0000-4000-8000-000000000001";

/** One SQL statement atomically creates the wallet and its one-time grant ledger entry. */
export async function ensureStarterPacks(queryable: Pick<PoolClient, "query">, playerId: string): Promise<void> {
  await queryable.query(
    `WITH new_wallet AS (
       INSERT INTO public.player_wallets (player_id, pack_count)
       VALUES ($1, 20)
       ON CONFLICT (player_id) DO NOTHING
       RETURNING player_id
     )
     INSERT INTO public.pack_transactions (player_id, request_id, kind, amount)
     SELECT player_id, $2, 'grant', 20 FROM new_wallet`,
    [playerId, STARTER_GRANT_REQUEST_ID],
  );
}
