import { getCurrentPlayer } from "@/lib/auth/session";
import { getGameProfile } from "@/lib/game/packs";

export const runtime = "nodejs";

export async function GET() {
  try {
    const player = await getCurrentPlayer();
    if (!player) return Response.json({ error: "Unauthorized." }, { status: 401, headers: { "Cache-Control": "no-store" } });
    const { collection } = await getGameProfile(player);
    return Response.json(collection, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "Player collection is unavailable." }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
