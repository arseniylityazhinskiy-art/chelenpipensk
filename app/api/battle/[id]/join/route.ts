import { invitationStatus, joinBattle } from "@/lib/battle/service";
import {
  battleFailure,
  battleJson,
  currentPlayerOrResponse,
  ensureTrustedOrigin,
  readBattleBody,
} from "@/lib/battle/http";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };

/** Второй игрок присоединяется к ожидающей PvP-партии своим составом. */
export async function POST(request: Request, context: RouteContext) {
  const forbidden = ensureTrustedOrigin(request);
  if (forbidden) return forbidden;

  const player = await currentPlayerOrResponse();
  if (player instanceof Response) return player;

  const parsed = await readBattleBody(request);
  if (!parsed.ok) return parsed.response;

  const { id } = await context.params;

  try {
    return battleJson(await joinBattle(player, { cards: parsed.body.cards, sessionId: id }));
  } catch (error) {
    return battleFailure(error);
  }
}

export async function GET(_request: Request, context: RouteContext) {
  const player = await currentPlayerOrResponse();
  if (player instanceof Response) return player;
  try {
    const { id } = await context.params;
    return battleJson({ state: await invitationStatus(player, id) });
  } catch (error) {
    return battleFailure(error);
  }
}
