import { describe, expect, it } from "vitest";
import catalog from "@/lib/catalog.json";
import {
  deckProblems,
  DECK_MAXIMUM_SIZE,
  DECK_MINIMUM_SIZE,
  getDeckAddFailure,
  isDeckReady,
  type DeckCardIdentity,
} from "@/lib/game/deck-rules";

const identity = (card: (typeof catalog.cards)[number]): DeckCardIdentity => ({
  cardId: card.id,
  characterId: card.characterId,
  rarity: card.rarity,
});

const card = (cardId: string, characterId: string, rarity = "common"): DeckCardIdentity => ({
  cardId,
  characterId,
  rarity,
});

describe("правила колоды v1.1", () => {
  it("не даёт добавить карту, которой нет в коллекции", () => {
    expect(getDeckAddFailure(identity(catalog.cards[0]), 0, [])).toBe("not-owned");
    expect(getDeckAddFailure(identity(catalog.cards[0]), 1, [])).toBeNull();
  });

  it("разрешает две версии персонажа, но не третью", () => {
    const first = card("C001", "anton");
    const second = card("C002", "anton");
    expect(getDeckAddFailure(second, 1, [first])).toBeNull();
    expect(getDeckAddFailure(card("C003", "anton"), 1, [first, second])).toBe("character-limit");
  });

  it("ограничивает редкости: одна легендарная и две эпические", () => {
    const epic = card("C010", "boris", "epic");
    const epic2 = card("C011", "vera", "epic");
    expect(getDeckAddFailure(epic, 1, [])).toBeNull();
    expect(getDeckAddFailure(epic2, 1, [epic])).toBeNull();
    expect(getDeckAddFailure(card("C012", "gleb", "epic"), 1, [epic, epic2])).toBe("rarity-limit");

    const legendary = card("C020", "dina", "legendary");
    expect(getDeckAddFailure(legendary, 1, [])).toBeNull();
    expect(getDeckAddFailure(card("C021", "egor", "legendary"), 1, [legendary])).toBe("rarity-limit");
  });

  it("держит размер колоды 6–10 карт", () => {
    expect(DECK_MINIMUM_SIZE).toBe(6);
    expect(DECK_MAXIMUM_SIZE).toBe(10);
    expect(isDeckReady(5)).toBe(false);
    expect(isDeckReady(6)).toBe(true);
    expect(isDeckReady(10)).toBe(true);
    expect(isDeckReady(11)).toBe(false);
  });

  it("не даёт превысить размер колоды и перечисляет претензии", () => {
    const ten = Array.from({ length: 10 }, (_, index) => card(`C1${index}`, `char-${index}`));
    expect(getDeckAddFailure(card("C200", "new"), 1, ten)).toBe("deck-full");
    expect(deckProblems(ten.slice(0, 5))).toContain("Нужно минимум 6 карт");
    expect(deckProblems([...ten, card("C300", "extra")])).toContain("Допустимо не больше 10 карт");
  });
});
