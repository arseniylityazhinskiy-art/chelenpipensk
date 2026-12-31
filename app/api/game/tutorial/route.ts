import { getCurrentPlayer } from "@/lib/auth/session";
import { hasTrustedOrigin } from "@/lib/auth/origin";
import { isJsonObject, readJsonBody } from "@/lib/http/json-body";
import { finishTutorial, tutorialState } from "@/lib/game/tutorial";

function reply(body:unknown, status=200) {
  return Response.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
}

export async function GET() {
  try {
    const player = await getCurrentPlayer();
    if (!player) return reply({},401);
    return reply({account:player.telegramId,...await tutorialState(player.id)});
  } catch {
    return reply({},503);
  }
}

export async function POST(request:Request) {
  if (!hasTrustedOrigin(request)) return reply({},403);
  try {
    const player = await getCurrentPlayer();
    if (!player) return reply({},401);
    const body = await readJsonBody(request);
    if (!body.ok || !isJsonObject(body.body)) return reply({},400);
    const {account,status} = body.body;
    if (account !== player.telegramId) return reply({},409);
    if (status !== "completed" && status !== "skipped") return reply({},400);
    await finishTutorial(player.id,status);
    return reply({saved:true});
  } catch {
    return reply({},503);
  }
}
