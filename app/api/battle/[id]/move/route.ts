import { submitMove } from "@/lib/battle/service";
import {
  battleFailure,
  battleJson,
  currentPlayerOrResponse,
  ensureTrustedOrigin,
  readBattleBody,
} from "@/lib/battle/http";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * Ход игрока. Клиент присылает только намерение и номер хода, который видел;
 * проверка очереди, целей, способности и расчёт выполняются на сервере.
 */
export async function POST(request: Request, context: RouteContext) {
  const forbidden = ensureTrustedOrigin(request);
  if (forbidden) return forbidden;

  const player = await currentPlayerOrResponse();
  if (player instanceof Response) return player;

  const parsed = await readBattleBody(request);
  if (!parsed.ok) return parsed.response;

  const { id } = await context.params;

  try {
    const payload = await submitMove(player, id, {
      turn: parsed.body.turn,
      action: parsed.body.action,
      target: parsed.body.target,
      requestId: parsed.body.requestId,
    });
    return battleJson(payload);
  } catch (error) {
    return battleFailure(error);
  }
}
