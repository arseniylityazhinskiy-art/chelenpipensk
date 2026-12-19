import { getCurrentPlayer } from "@/lib/auth/session";

export const runtime = "nodejs";

export async function GET() {
  try {
    const player = await getCurrentPlayer();
    if (!player) {
      return Response.json(
        { error: "Unauthorized." },
        { status: 401, headers: { "Cache-Control": "no-store" } },
      );
    }

    return Response.json(
      {
        player: {
          telegramId: player.telegramId,
          displayName: player.displayName,
          username: player.username,
          avatarUrl: player.avatarUrl,
          xp: player.xp,
        },
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return Response.json(
      { error: "Authentication status is unavailable." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
