import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/session", () => ({ getCurrentPlayer: vi.fn() }));
vi.mock("@/lib/auth/origin", () => ({ hasTrustedOrigin: vi.fn() }));
vi.mock("@/lib/game/decks", () => ({
  addCardToDeck: vi.fn(),
  removeCardFromDeck: vi.fn(),
  getPlayerDeck: vi.fn(),
  DeckOperationError: class DeckOperationError extends Error { constructor(readonly code: string) { super(code); } },
}));

import { getCurrentPlayer } from "@/lib/auth/session";
import { hasTrustedOrigin } from "@/lib/auth/origin";
import { addCardToDeck, getPlayerDeck, removeCardFromDeck } from "@/lib/game/decks";
import { GET as getDeck } from "@/app/api/game/deck/route";
import { POST, DELETE } from "@/app/api/game/deck/cards/route";

beforeEach(() => vi.resetAllMocks());

const player = { id: "from-session", telegramId: "123", displayName: "Player", username: null, avatarUrl: null, xp: 0 };
const request = (method: string, body?: unknown) => new Request("https://game.example/api/game/deck/cards", {
  method,
  headers: { origin: "https://game.example", "content-type": "application/json" },
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});

describe("deck HTTP routes", () => {
  it("denies missing sessions and untrusted origins before a deck write", async () => {
    vi.mocked(hasTrustedOrigin).mockReturnValue(false);
    expect((await POST(request("POST", { cardId: "C001" }))).status).toBe(403);
    expect(getCurrentPlayer).not.toHaveBeenCalled();

    vi.mocked(hasTrustedOrigin).mockReturnValue(true);
    vi.mocked(getCurrentPlayer).mockResolvedValue(null);
    expect((await POST(request("POST", { cardId: "C001" }))).status).toBe(401);
    expect(addCardToDeck).not.toHaveBeenCalled();
  });

  it("derives deck ownership from the signed-in session and ignores client deck IDs", async () => {
    vi.mocked(hasTrustedOrigin).mockReturnValue(true);
    vi.mocked(getCurrentPlayer).mockResolvedValue(player);
    vi.mocked(addCardToDeck).mockResolvedValue(undefined);
    vi.mocked(getPlayerDeck).mockResolvedValue({ deckId: "owned-deck", catalogVersion: "1.5", count: 1, minimumSize: 6, maximumSize: 10, isReady: false, cards: [], collection: [] });
    const response = await POST(request("POST", { cardId: "C001", deckId: "someone-elses-deck", playerId: "attacker" }));
    expect(response.status).toBe(200);
    expect(addCardToDeck).toHaveBeenCalledWith("from-session", "C001");
  });

  it("requires a session to read, and scopes deletion to that player's deck", async () => {
    vi.mocked(getCurrentPlayer).mockResolvedValue(null);
    expect((await getDeck()).status).toBe(401);

    vi.mocked(hasTrustedOrigin).mockReturnValue(true);
    vi.mocked(getCurrentPlayer).mockResolvedValue(player);
    vi.mocked(removeCardFromDeck).mockResolvedValue(undefined);
    vi.mocked(getPlayerDeck).mockResolvedValue({ deckId: "owned-deck", catalogVersion: "1.5", count: 0, minimumSize: 6, maximumSize: 10, isReady: false, cards: [], collection: [] });
    expect((await DELETE(request("DELETE", { cardId: "C001", deckId: "other-deck" }))).status).toBe(200);
    expect(removeCardFromDeck).toHaveBeenCalledWith("from-session", "C001");
  });
});
