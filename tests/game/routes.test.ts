import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/session", () => ({ getCurrentPlayer: vi.fn() }));
vi.mock("@/lib/auth/origin", () => ({ hasTrustedOrigin: vi.fn() }));
vi.mock("@/lib/rate-limit/pack-open", () => ({ checkPackOpenRateLimit: vi.fn() }));
vi.mock("@/lib/game/packs", () => ({
  getGameProfile: vi.fn(),
  openPackForPlayer: vi.fn(),
  PackOpeningError: class PackOpeningError extends Error {
    code: string;
    constructor(code: string) {
      super(code);
      this.name = "PackOpeningError";
      this.code = code;
    }
  },
}));

import { getCurrentPlayer } from "@/lib/auth/session";
import { hasTrustedOrigin } from "@/lib/auth/origin";
import { PackOpeningError, openPackForPlayer } from "@/lib/game/packs";
import { checkPackOpenRateLimit } from "@/lib/rate-limit/pack-open";
import { POST } from "@/app/api/game/packs/open/route";
import { JSON_BODY_LIMIT_BYTES } from "@/lib/http/json-body";

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(checkPackOpenRateLimit).mockResolvedValue({ allowed: true });
});

describe("POST /api/game/packs/open", () => {
  const requestId = "a7e875a1-23a5-4e16-a3da-4a980e0e0e01";
  const request = (body: unknown) => new Request("https://game.example/api/game/packs/open", {
    method: "POST",
    headers: { origin: "https://game.example", "content-type": "application/json" },
    body: JSON.stringify(body),
  });

  const player = { id: "session-player-id", telegramId: "123", displayName: "Player", username: null, avatarUrl: null, xp: 0 };

  function authenticated(body: string, headers: Record<string, string> = {}) {
    vi.mocked(hasTrustedOrigin).mockReturnValue(true);
    vi.mocked(getCurrentPlayer).mockResolvedValue(player);
    return new Request("https://game.example/api/game/packs/open", {
      method: "POST",
      headers: { origin: "https://game.example", "content-type": "application/json", ...headers },
      body,
    });
  }

  it("rejects requests without trusted Origin or authenticated session", async () => {
    vi.mocked(hasTrustedOrigin).mockReturnValue(false);
    expect((await POST(request({ requestId }))).status).toBe(403);
    expect(getCurrentPlayer).not.toHaveBeenCalled();

    vi.mocked(hasTrustedOrigin).mockReturnValue(true);
    vi.mocked(getCurrentPlayer).mockResolvedValue(null);
    expect((await POST(request({ requestId }))).status).toBe(401);
    expect(openPackForPlayer).not.toHaveBeenCalled();
  });

  it("отвечает 429 с Retry-After до игровой логики, когда лимит исчерпан", async () => {
    vi.mocked(hasTrustedOrigin).mockReturnValue(true);
    vi.mocked(getCurrentPlayer).mockResolvedValue(player);
    vi.mocked(checkPackOpenRateLimit).mockResolvedValue({ allowed: false, retryAfterSeconds: 42 });

    const response = await POST(request({ requestId }));

    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("42");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({ error: "Too many pack opening requests." });
    expect(checkPackOpenRateLimit).toHaveBeenCalledWith(player.id);
    expect(openPackForPlayer).not.toHaveBeenCalled();
  });

  it("не вызывает игровую логику, если лимит проверить не удалось", async () => {
    vi.mocked(hasTrustedOrigin).mockReturnValue(true);
    vi.mocked(getCurrentPlayer).mockResolvedValue(player);
    vi.mocked(checkPackOpenRateLimit).mockRejectedValue(new Error("private database details"));

    const response = await POST(request({ requestId }));

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "Pack opening is temporarily unavailable." });
    expect(openPackForPlayer).not.toHaveBeenCalled();
  });

  it("проверяет лимит после аутентификации и использует серверный player.id", async () => {
    vi.mocked(hasTrustedOrigin).mockReturnValue(true);
    vi.mocked(getCurrentPlayer).mockResolvedValue(null);

    expect((await POST(request({ requestId: "forged-by-client" }))).status).toBe(401);
    expect(checkPackOpenRateLimit).not.toHaveBeenCalled();

    vi.mocked(getCurrentPlayer).mockResolvedValue(player);
    vi.mocked(openPackForPlayer).mockResolvedValue({
      card: { id: "card", name: "Card", rarity: "common" },
      packCount: 1,
      replayed: false,
    } as never);

    expect((await POST(request({ requestId }))).status).toBe(200);
    expect(checkPackOpenRateLimit).toHaveBeenCalledWith("session-player-id");
  });

  it("ограничивает размер тела и не доходит до игровой логики", async () => {
    const oversized = authenticated("{}", { "content-length": String(JSON_BODY_LIMIT_BYTES + 1) });
    const denied = await POST(oversized);

    expect(denied.status).toBe(413);
    expect(denied.headers.get("Cache-Control")).toBe("no-store");
    expect(await denied.json()).toEqual({ error: "Request body is too large." });
    expect(openPackForPlayer).not.toHaveBeenCalled();
  });

  it("отклоняет тело без ограничения по Content-Length, если оно слишком большое", async () => {
    const payload = JSON.stringify({ requestId, padding: "x".repeat(JSON_BODY_LIMIT_BYTES) });

    expect((await POST(authenticated(payload))).status).toBe(413);
    expect(openPackForPlayer).not.toHaveBeenCalled();
  });

  it("требует JSON content-type и корректный JSON", async () => {
    vi.mocked(hasTrustedOrigin).mockReturnValue(true);
    vi.mocked(getCurrentPlayer).mockResolvedValue(player);

    const wrongType = new Request("https://game.example/api/game/packs/open", {
      method: "POST",
      headers: { origin: "https://game.example", "content-type": "text/plain" },
      body: JSON.stringify({ requestId }),
    });
    expect((await POST(wrongType)).status).toBe(415);

    expect((await POST(authenticated("{not-json"))).status).toBe(400);

    const arrayBody = await POST(authenticated(JSON.stringify([requestId])));
    expect(arrayBody.status).toBe(400);
    expect(await arrayBody.json()).toEqual({ error: "A valid requestId is required." });
    expect(openPackForPlayer).not.toHaveBeenCalled();
  });

  it("возвращает 409 с машинно-читаемым кодом для зарезервированного requestId", async () => {
    vi.mocked(hasTrustedOrigin).mockReturnValue(true);
    vi.mocked(getCurrentPlayer).mockResolvedValue(player);
    vi.mocked(openPackForPlayer).mockRejectedValue(
      new (PackOpeningError as unknown as new (code: string) => Error)("reserved-request-id"),
    );

    const response = await POST(authenticated(JSON.stringify({ requestId: "00000000-0000-4000-8000-000000000001" })));

    expect(response.status).toBe(409);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({
      error: "Request ID is reserved.",
      code: "reserved-request-id",
    });
  });

  it("возвращает 409 без кода, когда наборы закончились", async () => {
    vi.mocked(hasTrustedOrigin).mockReturnValue(true);
    vi.mocked(getCurrentPlayer).mockResolvedValue(player);
    vi.mocked(openPackForPlayer).mockResolvedValue(null);

    const response = await POST(authenticated(JSON.stringify({ requestId })));

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: "No packs are available." });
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
