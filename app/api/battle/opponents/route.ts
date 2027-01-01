import { getPool } from "@/lib/db";
import { opponents } from "@/lib/battle/opponents";
import { battleFailure, battleJson, currentPlayerOrResponse } from "@/lib/battle/http";

export async function GET(request: Request) {
  const player = await currentPlayerOrResponse();
  if (player instanceof Response) return player;
  const params = new URL(request.url).searchParams;
  const page = params.get("page") ?? "0";
  const match = params.get("match");
  if (!/^\d{1,6}$/.test(page) ||
      (match !== null && !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(match))) {
    return battleJson({error:"Некорректный запрос"},400);
  }
  try {
    return battleJson(await opponents(getPool(), player.id, Number(page), match));
  } catch (error) {
    return battleFailure(error);
  }
}
