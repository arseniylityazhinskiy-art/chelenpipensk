import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/session", () => ({ getCurrentPlayer: vi.fn() }));
vi.mock("@/lib/auth/origin", () => ({ hasTrustedOrigin: vi.fn() }));
vi.mock("@/lib/game/packs", () => ({ getGameProfile: vi.fn(), openPackForPlayer: vi.fn() }));

import { getCurrentPlayer } from "@/lib/auth/session";
import { hasTrustedOrigin } from "@/lib/auth/origin";
import { openPackForPlayer } from "@/lib/game/packs";
import { POST } from "@/app/api/game/packs/open/route";

beforeEach(() => vi.resetAllMocks());

describe("POST /api/game/packs/open", () => {
  const requestId = "a7e875a1-23a5-4e16-a3da-4a980e0e0e01";
  const request = (body: unknown) => new Request("https://game.example/api/game/packs/open", {
    method: "POST",
    headers: { origin: "https://game.example", "content-type": "application/json" },
    body: JSON.stringify(body),
  });

  it("rejects requests without trusted Origin or authenticated session", async () => {
    vi.mocked(hasTrustedOrigin).mockReturnValue(false);
    expect((await POST(request({ requestId }))).status).toBe(403);
    expect(getCurrentPlayer).not.toHaveBeenCalled();

    vi.mocked(hasTrustedOrigin).mockReturnValue(true);
    vi.mocked(getCurrentPlayer).mockResolvedValue(null);
    expect((await POST(request({ requestId }))).status).toBe(401);
    expect(openPackForPlayer).not.toHaveBeenCalled();
  });

  it("uses the session player ID and accepts no client supplied identity or result", async () => {
    const player = { id: "session-player-id", telegramId: "123", displayName: "Player", username: null, avatarUrl: null, xp: 0 };
    vi.mocked(hasTrustedOrigin).mockReturnValue(true);
    vi.mocked(getCurrentPlayer).mockResolvedValue(player);
    vi.mocked(openPackForPlayer).mockResolvedValue({ card: { id: "server-card" } as never, packCount: 19, replayed: false });

    const response = await POST(request({ requestId, telegramId: "attacker-id", cardId: "fake-card" }));
    expect(response.status).toBe(200);
    expect(openPackForPlayer).toHaveBeenCalledWith(player.id, requestId);
    expect(await response.json()).toMatchObject({ packCount: 19, replayed: false, card: { id: "server-card" } });
  });
});
