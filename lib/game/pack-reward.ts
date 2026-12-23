import "server-only";
import { randomInt } from "node:crypto";
import catalog from "@/lib/catalog.json";

const APPROVED_WEIGHTS: Record<string, number> = {
  common: 50,
  uncommon: 25,
  rare: 15,
  epic: 8,
  legendary: 2,
};

export type PackCard = (typeof catalog.cards)[number];

function assertApprovedCatalog() {
  const weights = Object.fromEntries(catalog.rarities.map(({ id, dropChance }) => [id, dropChance]));
  if (
    catalog.version !== "1.6" || catalog.cards.length !== 80 ||
    Object.keys(weights).length !== Object.keys(APPROVED_WEIGHTS).length ||
    Object.entries(APPROVED_WEIGHTS).some(([rarity, chance]) => weights[rarity] !== chance)
  ) {
    throw new Error("The approved catalog does not match the pack rules.");
  }
}

/** Server-side weighted selection; nextInt injection allows deterministic boundary tests. */
export function choosePackCard(nextInt: (maxExclusive: number) => number = randomInt): PackCard {
  assertApprovedCatalog();
  const rarityRoll = nextInt(100);
  if (!Number.isInteger(rarityRoll) || rarityRoll < 0 || rarityRoll >= 100) {
    throw new RangeError("Random rarity roll is out of range.");
  }

  let cumulative = 0;
  let selectedRarity: string | undefined;
  for (const rarity of catalog.rarities) {
    cumulative += rarity.dropChance;
    if (rarityRoll < cumulative) {
      selectedRarity = rarity.id;
      break;
    }
  }
  if (!selectedRarity) throw new Error("No rarity selected.");

  const candidates = catalog.cards.filter((card) => card.rarity === selectedRarity);
  if (candidates.length === 0) throw new Error("Selected rarity has no cards.");
  const cardRoll = nextInt(candidates.length);
  if (!Number.isInteger(cardRoll) || cardRoll < 0 || cardRoll >= candidates.length) {
    throw new RangeError("Random card roll is out of range.");
  }
  return candidates[cardRoll];
}
