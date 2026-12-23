/**
 * Правила колоды v1.1 (Combat Spec §5, Freeze §4).
 *
 *   • в колоде 6–10 карт;
 *   • не больше двух версий одного персонажа;
 *   • не больше одной легендарной карты;
 *   • не больше двух эпических карт;
 *   • в бой берутся ровно три карты из колоды.
 *
 * Существующие колоды игроков не удаляются и не переписываются: правила
 * проверяются при добавлении карты и при готовности колоды, поэтому колоду
 * можно привести в соответствие через интерфейс.
 */

export type DeckCardIdentity = { cardId: string; characterId: string; rarity: string };

export type DeckRuleFailure =
  | "not-owned"
  | "character-limit"
  | "rarity-limit"
  | "deck-full";

export const DECK_MINIMUM_SIZE = 6;
export const DECK_MAXIMUM_SIZE = 10;
export const MAX_VERSIONS_PER_CHARACTER = 2;
export const MAX_LEGENDARY = 1;
export const MAX_EPIC = 2;

function countRarity(cards: readonly DeckCardIdentity[], rarity: string): number {
  return cards.filter((card) => card.rarity === rarity).length;
}

export function getDeckAddFailure(
  candidate: DeckCardIdentity,
  ownedQuantity: number,
  currentCards: DeckCardIdentity[],
): DeckRuleFailure | null {
  if (ownedQuantity < 1) return "not-owned";
  if (currentCards.length >= DECK_MAXIMUM_SIZE) return "deck-full";
  if (currentCards.some((card) => card.cardId === candidate.cardId)) return "character-limit";
  const versions = currentCards.filter((card) => card.characterId === candidate.characterId).length;
  if (versions >= MAX_VERSIONS_PER_CHARACTER) return "character-limit";
  if (candidate.rarity === "legendary" && countRarity(currentCards, "legendary") >= MAX_LEGENDARY) {
    return "rarity-limit";
  }
  if (candidate.rarity === "epic" && countRarity(currentCards, "epic") >= MAX_EPIC) return "rarity-limit";
  return null;
}

export function isDeckReady(cardCount: number): boolean {
  return cardCount >= DECK_MINIMUM_SIZE && cardCount <= DECK_MAXIMUM_SIZE;
}

/** Полный список претензий к колоде для интерфейса (пусто — колода готова). */
export function deckProblems(cards: readonly DeckCardIdentity[]): string[] {
  const problems: string[] = [];
  if (cards.length < DECK_MINIMUM_SIZE) problems.push(`Нужно минимум ${DECK_MINIMUM_SIZE} карт`);
  if (cards.length > DECK_MAXIMUM_SIZE) problems.push(`Допустимо не больше ${DECK_MAXIMUM_SIZE} карт`);
  const versions = new Map<string, number>();
  for (const card of cards) versions.set(card.characterId, (versions.get(card.characterId) ?? 0) + 1);
  for (const count of versions.values()) {
    if (count > MAX_VERSIONS_PER_CHARACTER) {
      problems.push(`Не больше ${MAX_VERSIONS_PER_CHARACTER} версий одного персонажа`);
      break;
    }
  }
  if (countRarity(cards, "legendary") > MAX_LEGENDARY) problems.push(`Не больше ${MAX_LEGENDARY} легендарной карты`);
  if (countRarity(cards, "epic") > MAX_EPIC) problems.push(`Не больше ${MAX_EPIC} эпических карт`);
  return problems;
}
