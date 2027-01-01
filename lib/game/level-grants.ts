import "server-only";
import type { PoolClient } from "pg";
import { levelOf } from "./levels";

// Caller has ensured the starter wallet exists. Only freshly inserted levels
// affect the wallet. Backfill and a concurrent finish may race on the same
// unique key, but never credit the same level twice.
export async function grantLevels(db: Pick<PoolClient, "query">, playerId: string, xp: number,
  battle?: { id: string; gained: number }) {
  const level = levelOf(xp);
  if (level === 1) return;
  const prior = battle ? levelOf(xp - battle.gained) : level;
  await db.query(
    `WITH issued AS (
       INSERT INTO public.pack_transactions (player_id, request_id, kind, amount, xp_level, level_session)
       SELECT p.id, gen_random_uuid(), 'grant', CASE WHEN n % 5 = 0 THEN 3 ELSE 1 END,
              n, CASE WHEN n > $4 THEN $5::uuid END
       FROM public.players p JOIN public.player_wallets w ON w.player_id=p.id
       CROSS JOIN generate_series(2, $3::integer) AS n
       WHERE p.id=$1 AND p.xp >= $2 AND NOT EXISTS (
         SELECT FROM public.pack_transactions t WHERE t.player_id=p.id AND t.xp_level=n
       )
       ORDER BY n
       ON CONFLICT (player_id, xp_level) WHERE xp_level IS NOT NULL DO NOTHING
       RETURNING amount
     )
     UPDATE public.player_wallets SET pack_count=pack_count+(SELECT sum(amount) FROM issued),
       updated_at=now()
     WHERE player_id=$1 AND EXISTS (SELECT FROM issued)`,
    [playerId, xp, level, prior, battle?.id ?? null],
  );
}
