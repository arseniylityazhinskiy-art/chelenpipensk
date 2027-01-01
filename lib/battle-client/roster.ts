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
  restRemaining?: number;
  id: string;
  characterId: string;
};

/** Сколько версий персонажа уже в составе. */
export function characterVersions(cards: RosterCard[], characterId: string): number {
  return cards.filter((card) => card.characterId === characterId).length;
}

/** Почему карту нельзя добавить в состав (null — можно). */
export function addToRosterProblem(cards: RosterCard[], candidate: RosterCard): string | null {
  if (candidate.restRemaining) return restLabel(candidate.restRemaining);
  if (cards.length >= TEAM_SIZE) return `В составе уже ${TEAM_SIZE} карты`;
  if (cards.some((card) => card.id === candidate.id)) return "Эта карта уже в составе";
  if (characterVersions(cards, candidate.characterId) >= MAX_VERSIONS_PER_CHARACTER) {
    return `Не больше ${MAX_VERSIONS_PER_CHARACTER} версий одного персонажа`;
  }
  return null;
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
  return null;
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
