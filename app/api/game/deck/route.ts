import { getCurrentPlayer } from "@/lib/auth/session";
import { getPlayerDeck } from "@/lib/game/decks";

export const runtime = "nodejs";

export async function GET() {
  try {
    const player = await getCurrentPlayer();
    if (!player) return Response.json({ error: "Unauthorized." }, { status: 401, headers: { "Cache-Control": "no-store" } });
    return Response.json(await getPlayerDeck(player), { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "Player deck is unavailable." }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
