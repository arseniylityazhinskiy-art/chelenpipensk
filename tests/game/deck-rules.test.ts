import { describe, expect, it } from "vitest";
import catalog from "@/lib/catalog.json";
import { getDeckAddFailure, isDeckReady, type DeckCardIdentity } from "@/lib/game/deck-rules";

const identity = (card: (typeof catalog.cards)[number]): DeckCardIdentity => ({
  cardId: card.id,
  characterId: card.characterId,
  rarity: card.rarity,
});

describe("deck constraints", () => {
  it("rejects cards the player does not own and accepts a collection copy", () => {
    const candidate = identity(catalog.cards[0]);
    expect(getDeckAddFailure(candidate, 0, [])).toBe("not-owned");
    expect(getDeckAddFailure(candidate, 1, [])).toBeNull();
  });

  it("does not allow extra copies of the same character at the same rarity, regardless of card ID", () => {
    const current: DeckCardIdentity = { cardId: "catalog-copy-a", characterId: "character-1", rarity: "rare" };
    const candidate: DeckCardIdentity = { cardId: "catalog-copy-b", characterId: "character-1", rarity: "rare" };
    expect(getDeckAddFailure(candidate, 8, [current])).toBe("same-character-rarity");
  });

  it("allows the same character at a different rarity", () => {
    const common = catalog.cards.find((card) => card.characterId === catalog.cards[0].characterId)!;
    const differentRarity = catalog.cards.find((card) => card.characterId === common.characterId && card.rarity !== common.rarity)!;
    expect(getDeckAddFailure(identity(differentRarity), 1, [identity(common)])).toBeNull();
  });

  it("counts exactly 15 cards as ready, keeps smaller decks as drafts, and allows larger decks", () => {
    expect(isDeckReady(14)).toBe(false);
    expect(isDeckReady(15)).toBe(true);
    expect(isDeckReady(16)).toBe(true);
  });
});
