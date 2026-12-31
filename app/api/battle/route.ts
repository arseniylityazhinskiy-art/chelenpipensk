import { privateInvitesEnabled } from "@/lib/battle-client/invite";
import { currentBattle, createBattle } from "@/lib/battle/service";
import {
  battleFailure,
  battleJson,
  currentPlayerOrResponse,
  ensureTrustedOrigin,
  readBattleBody,
} from "@/lib/battle/http";

export const runtime = "nodejs";

/** Текущая партия игрока: нужна для восстановления экрана после перезагрузки. */
export async function GET() {
  const player = await currentPlayerOrResponse();
  if (player instanceof Response) return player;

  try {
    const payload = await currentBattle(player);
    // Нет боёв — явный null, чтобы клиенту не приходилось разбирать "null".
    return battleJson(payload ?? { battle: null });
  } catch (error) {
    return battleFailure(error);
  }
}

/** Создание боя: PvE стартует сразу, PvP ждёт второго игрока. */
export async function POST(request: Request) {
  const forbidden = ensureTrustedOrigin(request);
  if (forbidden) return forbidden;

  const player = await currentPlayerOrResponse();
  if (player instanceof Response) return player;

  const parsed = await readBattleBody(request);
  if (!parsed.ok) return parsed.response;

  try {
    const { mode, cards, isPrivate } = parsed.body;
    if (isPrivate && !privateInvitesEnabled()) return battleJson({ error: "Invites unavailable" }, 503);
    const payload = await createBattle(player, { mode, cards, isPrivate });
    return battleJson(payload, payload.replayed ? 200 : 201);
  } catch (error) {
    return battleFailure(error);
  }
}
