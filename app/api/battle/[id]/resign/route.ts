import { resignBattle } from "@/lib/battle/service";
import { battleFailure, battleJson, currentPlayerOrResponse, ensureTrustedOrigin } from "@/lib/battle/http";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };

/** Отказ от незавершённой партии: освобождает игрока, награды не начисляются. */
export async function POST(request: Request, context: RouteContext) {
  const forbidden = ensureTrustedOrigin(request);
  if (forbidden) return forbidden;

  const player = await currentPlayerOrResponse();
  if (player instanceof Response) return player;

  const { id } = await context.params;

  try {
    return battleJson(new URL(request.url).searchParams.has("waiting")
      ? await resignBattle(player, id, undefined, true)
      : await resignBattle(player, id));
  } catch (error) {
    return battleFailure(error);
  }
}
