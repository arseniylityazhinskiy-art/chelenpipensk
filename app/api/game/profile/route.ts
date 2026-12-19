import { getCurrentPlayer } from "@/lib/auth/session";
import { getGameProfile } from "@/lib/game/packs";

export const runtime = "nodejs";

export async function GET() {
  try {
    const player = await getCurrentPlayer();
    if (!player) return Response.json({ error: "Unauthorized." }, { status: 401, headers: { "Cache-Control": "no-store" } });
    return Response.json(await getGameProfile(player), { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "Game profile is unavailable." }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
