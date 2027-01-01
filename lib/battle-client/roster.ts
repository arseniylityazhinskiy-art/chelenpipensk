import { restLabel } from "@/lib/game/card-rest";
/**
 * Подсказки по составу на бой (v1.1).
 *
 * Клиент проверяет только композицию, чтобы игрок сразу видел, почему кнопка
 * неактивна: ровно три карты, не больше двух версий одного персонажа. Сами
 * боевые правила и принадлежность карт проверяет сервер (`invalid-team`).
 */
export const TEAM_SIZE = 3;
export const MAX_VERSIONS_PER_CHARACTER = 2;

export type RosterCard = {
  rarity?: string;
  quantity?: number;
  restRemaining?: number;
  id: string;
  characterId: string;
};

/** Сколько версий персонажа уже в составе. */
export function characterVersions(cards: RosterCard[], characterId: string): number {
  return cards.filter((card) => card.characterId === characterId).length;
}

export function rarityProblem(cards: readonly { rarity?: string }[]): string | null {
  if (cards.filter(c => c.rarity === "legendary").length > 1) return "Только одна легендарная карта";
  if (cards.filter(c => c.rarity === "epic").length > 2) return "Не больше двух эпических карт";
  return null;
}

/** Почему карту нельзя добавить в состав (null — можно). */
export function addToRosterProblem(cards: RosterCard[], candidate: RosterCard): string | null {
  if (candidate.quantity === 0) return "Нет в наличии";
  if (candidate.restRemaining) return restLabel(candidate.restRemaining);
  if (cards.length >= TEAM_SIZE) return `В составе уже ${TEAM_SIZE} карты`;
  if (cards.some((card) => card.id === candidate.id)) return "Эта карта уже в составе";
  if (characterVersions(cards, candidate.characterId) >= MAX_VERSIONS_PER_CHARACTER) {
    return `Не больше ${MAX_VERSIONS_PER_CHARACTER} версий одного персонажа`;
  }
  return rarityProblem([...cards, candidate]);
}

/** Почему состав не готов к бою (null — готов). */
export function rosterProblem(cards: RosterCard[]): string | null {
  if (cards.some(card => card.restRemaining)) return "Выбери карты без отдыха";
  if (cards.length !== TEAM_SIZE) return `Нужно ровно ${TEAM_SIZE} карты`;
  if (new Set(cards.map((card) => card.id)).size !== cards.length) return "Карты в составе повторяются";
  const counts = new Map<string, number>();
  for (const card of cards) counts.set(card.characterId, (counts.get(card.characterId) ?? 0) + 1);
  for (const count of counts.values()) {
    if (count > MAX_VERSIONS_PER_CHARACTER) return `Не больше ${MAX_VERSIONS_PER_CHARACTER} версий одного персонажа`;
  }
  if (cards.some(c => c.quantity === 0)) return "Нет в наличии";
  return rarityProblem(cards);
}

export function isRosterReady(cards: RosterCard[]): boolean {
  return rosterProblem(cards) === null;
}

/** Оставшиеся слоты состава. */
export function emptySlots(cards: RosterCard[]): number {
  return Math.max(0, TEAM_SIZE - cards.length);
}

/** Переключает карту в составе: выбранную убирает, новую добавляет. */
export function toggleRosterCard<T extends RosterCard>(cards: T[], card: T): T[] {
  if (cards.some((entry) => entry.id === card.id)) return cards.filter((entry) => entry.id !== card.id);
  if (addToRosterProblem(cards, card) !== null) return cards;
  return [...cards, card];
}
