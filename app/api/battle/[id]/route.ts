import { getPool } from "@/lib/db";
import { loadBattle } from "@/lib/battle/service";
import { battleFailure, battleJson, currentPlayerOrResponse } from "@/lib/battle/http";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };

/** Состояние конкретной партии для её участника. */
export async function GET(_request: Request, context: RouteContext) {
  const player = await currentPlayerOrResponse();
  if (player instanceof Response) return player;

  const { id } = await context.params;

  try {
    return battleJson(await loadBattle(getPool(), player.id, id));
  } catch (error) {
    return battleFailure(error);
  }
}
