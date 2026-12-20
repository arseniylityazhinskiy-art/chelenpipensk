import { getPool } from "@/lib/db";
import { listBattleHistory } from "@/lib/battle/service";
import { battleFailure, battleJson, currentPlayerOrResponse } from "@/lib/battle/http";

export const runtime = "nodejs";

/** История боёв игрока: только чтение, без экономики и наград. */
export async function GET() {
  const player = await currentPlayerOrResponse();
  if (player instanceof Response) return player;

  try {
    return battleJson({ battles: await listBattleHistory(player.id, getPool()) });
  } catch (error) {
    return battleFailure(error);
  }
}
