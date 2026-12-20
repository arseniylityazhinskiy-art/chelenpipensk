/**
 * Подсказки по составу на бой.
 *
 * Клиент проверяет только композицию (сколько карт, персонажи, роли), чтобы
 * игрок сразу видел, почему кнопка «Дальше» неактивна. Это не дублирование
 * боевых правил: сервер всё равно проверяет состав сам и отвечает
 * `invalid-team`, а здесь используются те же утверждённые константы
 * (`RULES.teamSize`, `RULES.maxPerRole`) — никаких новых чисел.
 */
import { CHARACTER_BY_ID, RULES, type Role } from "@/lib/battle/config";

export type RosterCard = {
  id: string;
  characterId: string;
};

export function roleOf(characterId: string): Role | null {
  return CHARACTER_BY_ID[characterId]?.role ?? null;
}

/** Почему карту нельзя добавить в состав (null — можно). */
export function addToRosterProblem(cards: RosterCard[], candidate: RosterCard): string | null {
  if (cards.length >= RULES.teamSize) return `В составе уже ${RULES.teamSize} карты`;
  if (cards.some((card) => card.id === candidate.id)) return "Эта карта уже в составе";
  if (cards.some((card) => card.characterId === candidate.characterId)) {
    return "Персонаж уже в составе — нужны три разных";
  }
  const role = roleOf(candidate.characterId);
  if (role && cards.filter((card) => roleOf(card.characterId) === role).length >= RULES.maxPerRole) {
    return "Не больше двух карт одной роли";
  }
  return null;
}

/** Почему состав не готов к бою (null — готов). */
export function rosterProblem(cards: RosterCard[]): string | null {
  if (cards.length !== RULES.teamSize) return `Нужно ровно ${RULES.teamSize} карты`;
  if (new Set(cards.map((card) => card.id)).size !== cards.length) return "Карты в составе повторяются";
  if (new Set(cards.map((card) => card.characterId)).size !== cards.length) {
    return "Нужны три разных персонажа";
  }
  for (const role of ["striker", "guardian", "seer"] as Role[]) {
    if (cards.filter((card) => roleOf(card.characterId) === role).length > RULES.maxPerRole) {
      return "Не больше двух карт одной роли";
    }
  }
  return null;
}

export function isRosterReady(cards: RosterCard[]): boolean {
  return cards.length === RULES.teamSize && rosterProblem(cards) === null;
}

/** Оставшиеся слоты состава. */
export function emptySlots(cards: RosterCard[]): number {
  return Math.max(0, RULES.teamSize - cards.length);
}

/** Переключает карту в составе: выбранную убирает, новую добавляет. */
export function toggleRosterCard<T extends RosterCard>(cards: T[], card: T): T[] {
  if (cards.some((entry) => entry.id === card.id)) return cards.filter((entry) => entry.id !== card.id);
  if (addToRosterProblem(cards, card) !== null) return cards;
  return [...cards, card];
}
