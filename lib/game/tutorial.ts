import "server-only";
import { getPool } from "@/lib/db";

export async function tutorialState(id: string) {
  const {rows} = await getPool().query<{pending:boolean;busy:boolean}>(`
    SELECT tutorial_status='pending' AS pending, EXISTS (
      SELECT 1 FROM public.battle_sessions
      WHERE (player_a=$1 OR player_b=$1) AND status IN ('active','waiting')
        AND expires_at>clock_timestamp()
    ) AS busy FROM public.players WHERE id=$1`, [id]);
  return rows[0];
}

export async function finishTutorial(id:string, status:"completed"|"skipped") {
  // Replays never reopen onboarding or downgrade a completed run.
  await getPool().query(`UPDATE public.players SET tutorial_status=$2
    WHERE id=$1 AND (tutorial_status='pending' OR (tutorial_status='skipped' AND $2='completed'))`,
    [id,status]);
}
