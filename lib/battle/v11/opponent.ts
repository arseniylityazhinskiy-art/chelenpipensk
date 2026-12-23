/**
 * Противник для PvE: состав из тех же 80 карт, что и у игрока.
 *
 * Правила Freeze §2: ИИ играет по тем же правилам, что и человек. Здесь
 * выбирается только состав — детерминированно, из seed боя, чтобы восстановление
 * партии давало ровно того же противника. Редкости повторяют состав игрока,
 * поэтому лёгкий бой не превращается в бой против легендарных карт.
 */
import { CARDS_V11 } from "./cards";
import { TEAM_SIZE } from "./engine";
import type { CardData } from "./types";

const RARITY_ORDER = ["common", "uncommon", "rare", "epic", "legendary"] as const;

function hashSeed(seed: string): number {
  let hash = 2166136261;
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function makeRng(seed: string): () => number {
  let state = hashSeed(seed);
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(items: T[], rng: () => number): T[] {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(rng() * (index + 1));
    const left = copy[index] as T;
    copy[index] = copy[swap] as T;
    copy[swap] = left;
  }
  return copy;
}

/**
 * Состав ИИ: одна карта на персонажа, редкости — как у команды игрока.
 * Персонажи, выбранные игроком, не повторяются. Без seed состава нет: иначе
 * бой нельзя восстановить.
 */
export function opponentTeam(seed: string, playerTeam: readonly string[]): string[] {
  if (!seed) throw new Error("Состав ИИ нельзя построить без seed боя");
  if (playerTeam.length !== TEAM_SIZE) {
    throw new Error(`В составе игрока ${playerTeam.length} карт, нужно ${TEAM_SIZE}`);
  }

  const playerCards = playerTeam.map((cardId) => {
    const card = CARDS_V11.find((entry) => entry.id === cardId);
    if (!card) throw new Error(`Неизвестная карта ${cardId}`);
    return card;
  });
  const rarities = playerCards
    .map((card) => card.rarity)
    .sort((left, right) => RARITY_ORDER.indexOf(left) - RARITY_ORDER.indexOf(right));

  const rng = makeRng(`${seed}:opponent`);
  const characters = Array.from(new Set(CARDS_V11.map((card) => card.characterId)));
  const order = shuffle(characters, rng);
  const usedByPlayer = new Set(playerCards.map((card) => card.characterId));
  const used = new Set<string>();
  const team: string[] = [];

  for (const rarity of rarities) {
    const character = order.find((candidate) => {
      if (used.has(candidate) || usedByPlayer.has(candidate)) return false;
      return CARDS_V11.some((card) => card.characterId === candidate && card.rarity === rarity);
    });
    const fallback = order.find((candidate) => !used.has(candidate) && !usedByPlayer.has(candidate));
    const chosen = character ?? fallback;
    if (!chosen) break;
    const card =
      CARDS_V11.find((entry) => entry.characterId === chosen && entry.rarity === rarity) ??
      (CARDS_V11.find((entry) => entry.characterId === chosen) as CardData | undefined);
    if (!card) break;
    used.add(chosen);
    team.push(card.id);
  }

  if (team.length !== TEAM_SIZE) throw new Error("Не удалось собрать состав ИИ");
  return team;
}
