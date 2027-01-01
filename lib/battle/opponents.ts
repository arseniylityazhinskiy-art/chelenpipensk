import "server-only";
import { levelOf } from "@/lib/game/levels";
import type { Pool } from "pg";

export type Rival = {
  match: string;
  name: string;
  level: number;
  total: number;
  wins: number;
  losses: number;
  draws: number;
  last: string;
};
export type Meeting = {
  id: string;
  date: string;
  result: "win" | "loss" | "draw";
  technical: boolean;
  rounds: number | null;
  actions: number | null;
};
export type RivalPage = { more: boolean } & ({ rivals: Rival[] } | { meetings: Meeting[] });

const mine = `WITH mine AS (
  SELECT id, finished_at, result,
    CASE WHEN player_a=$1 THEN player_b ELSE player_a END AS rival,
    CASE WHEN outcome='draw' THEN 'draw'
         WHEN (player_a=$1 AND outcome='win_a') OR (player_b=$1 AND outcome='win_b') THEN 'win'
         ELSE 'loss' END AS verdict
  FROM public.battle_sessions
  WHERE mode='pvp' AND status='finished' AND player_b IS NOT NULL
    AND (player_a=$1 OR player_b=$1)
)`;

const size = 10;

// A shared match identifies the pair without exposing either player's ID.
export async function opponents(pool: Pool, player: string, page: number, match: string | null): Promise<RivalPage> {
  if (match) {
    const {rows} = await pool.query<Meeting>(`${mine}
      SELECT id, finished_at AS date, verdict AS result,
        COALESCE(result->>'endedBy'='timeout',false) AS technical,
        result->'rounds' AS rounds, result->'actions' AS actions
      FROM mine WHERE rival=(SELECT rival FROM mine WHERE id=$2)
      ORDER BY finished_at DESC, id DESC LIMIT $3 OFFSET $4`,
      [player, match, size+1, page*size]);
    return { meetings: rows.slice(0,size), more: rows.length>size };
  }
  const {rows} = await pool.query<Omit<Rival, "level"> & { xp: number }>(`${mine}
    SELECT min(m.id::text) AS match, p.display_name AS name, p.xp, max(m.finished_at) AS last,
      count(*)::int AS total, count(*) FILTER (WHERE verdict='win')::int AS wins,
      count(*) FILTER (WHERE verdict='loss')::int AS losses,
      count(*) FILTER (WHERE verdict='draw')::int AS draws
    FROM mine m JOIN public.players p ON p.id=m.rival
    GROUP BY p.id,p.display_name ORDER BY last DESC, match DESC LIMIT $2 OFFSET $3`,
    [player, size+1, page*size]);
  return { rivals: rows.slice(0,size).map(({xp,...rival}) => ({...rival,level:levelOf(xp)})), more: rows.length>size };
}
