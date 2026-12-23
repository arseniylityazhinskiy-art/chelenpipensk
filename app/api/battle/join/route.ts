import { joinBattle } from "@/lib/battle/service";
import {
  battleFailure,
  battleJson,
  currentPlayerOrResponse,
  ensureTrustedOrigin,
  readBattleBody,
} from "@/lib/battle/http";

export const runtime = "nodejs";

/** Подбор соперника: самая старая ожидающая PvP-партия другого игрока. */
export async function POST(request: Request) {
  const forbidden = ensureTrustedOrigin(request);
  if (forbidden) return forbidden;

  const player = await currentPlayerOrResponse();
  if (player instanceof Response) return player;

  const parsed = await readBattleBody(request);
  if (!parsed.ok) return parsed.response;

  try {
    return battleJson(await joinBattle(player, { cards: parsed.body.cards }));
  } catch (error) {
    return battleFailure(error);
  }
}
