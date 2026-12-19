import { afterEach, describe, expect, it, vi } from "vitest";
import catalog from "../lib/catalog.json";
import { drawRandomCard } from "../lib/rewards";

describe("prototype card draw", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    [0, "common"],
    [0.499999, "common"],
    [0.5, "uncommon"],
    [0.749999, "uncommon"],
    [0.75, "rare"],
    [0.899999, "rare"],
    [0.9, "epic"],
    [0.979999, "epic"],
    [0.98, "legendary"],
    [0.999999, "legendary"],
  ] as const)("selects rarity %s at the deterministic boundary", (roll, rarity) => {
    vi.spyOn(Math, "random")
      .mockReturnValueOnce(roll)
      .mockReturnValueOnce(0);

    const card = drawRandomCard();

    expect(card?.rarity).toBe(rarity);
  });

  it.each([
    ["common", 0],
    ["common", 0.999999],
    ["legendary", 0],
    ["legendary", 0.999999],
  ] as const)("selects a card inside the %s rarity at card-roll %s", (rarity, cardRoll) => {
    const matchingCards = catalog.cards.filter((card) => card.rarity === rarity);
    const expectedCard = matchingCards[Math.floor(cardRoll * matchingCards.length)];
    const rarityRoll = catalog.rarities
      .slice(0, catalog.rarities.findIndex((entry) => entry.id === rarity))
      .reduce((total, entry) => total + entry.dropChance, 0) / 100;

    vi.spyOn(Math, "random")
      .mockReturnValueOnce(rarityRoll)
      .mockReturnValueOnce(cardRoll);

    expect(drawRandomCard()).toEqual(expectedCard);
  });
});
