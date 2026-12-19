export type DeckCardIdentity = { cardId: string; characterId: string; rarity: string };

export type DeckRuleFailure = "not-owned" | "same-character-rarity";

export function getDeckAddFailure(
  candidate: DeckCardIdentity,
  ownedQuantity: number,
  currentCards: DeckCardIdentity[],
): DeckRuleFailure | null {
  if (ownedQuantity < 1) return "not-owned";
  if (currentCards.some((card) => card.characterId === candidate.characterId && card.rarity === candidate.rarity)) {
    return "same-character-rarity";
  }
  return null;
}

export function isDeckReady(cardCount: number): boolean {
  return cardCount >= 15;
}
