import { getPool } from "@/lib/db";
import { battleStats } from "@/lib/battle/service";
import { battleFailure, battleJson, currentPlayerOrResponse } from "@/lib/battle/http";

export const runtime = "nodejs";

/** Сводка боёв игрока для профиля: только чтение, по всей истории. */
export async function GET() {
  const player = await currentPlayerOrResponse();
  if (player instanceof Response) return player;

  try {
    return battleJson(await battleStats(player.id, getPool()));
  } catch (error) {
    return battleFailure(error);
  }
}
