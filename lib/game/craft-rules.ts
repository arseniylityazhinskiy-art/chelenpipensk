import catalog from "@/lib/catalog.json";

const ladder = ["common", "uncommon", "rare", "epic", "legendary"];
export const craftCost = 3;

export function craftOptions(cardId: string) {
  if (catalog.version !== "1.6") return [];
  const source = catalog.cards.find(c => c.id === cardId && c.dataStatus === "approved");
  if (!source) return [];
  const rank = ladder.indexOf(source.rarity);
  if (rank < 0 || rank === ladder.length - 1) return [];
  return catalog.cards.filter(c => c.rarity === ladder[rank + 1] && c.dataStatus === "approved");
}
