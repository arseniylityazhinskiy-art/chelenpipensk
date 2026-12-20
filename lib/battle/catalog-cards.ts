/**
 * Индекс утверждённого каталога карт (lib/catalog.json, версия 1.5).
 *
 * Модуль отвечает только за чтение каталога: он не знает правил боя и не
 * импортирует конфигурацию движка, поэтому его можно безопасно использовать
 * и на сервере, и в клиентских компонентах (только чтение данных).
 *
 * Боевые карты v3 привязаны к реальным картам каталога: одна карта каталога =
 * одна карта в бою, поэтому колода игрока напрямую превращается в состав.
 */
import catalog from "@/lib/catalog.json";

export const CATALOG_VERSION: string = catalog.version;

export type CatalogRarity = "common" | "uncommon" | "rare" | "epic" | "legendary";

export type CatalogCard = (typeof catalog.cards)[number];

export type CatalogCharacter = (typeof catalog.characters)[number];

/** Порядок редкостей от обычной к легендарной: он же tier способности. */
export const CATALOG_RARITIES: readonly CatalogRarity[] = [
  "common",
  "uncommon",
  "rare",
  "epic",
  "legendary",
] as const;

export const CATALOG_CARDS: readonly CatalogCard[] = catalog.cards;

export const CATALOG_CHARACTERS: readonly CatalogCharacter[] = catalog.characters;

export const CATALOG_CARD_BY_ID: Readonly<Record<string, CatalogCard>> = Object.fromEntries(
  catalog.cards.map((card) => [card.id, card]),
);

export function isCatalogRarity(value: string): value is CatalogRarity {
  return (CATALOG_RARITIES as readonly string[]).includes(value);
}

/** Перезарядка способности по редкости — утверждена в каталоге. */
export const CATALOG_RARITY_COOLDOWN: Readonly<Record<CatalogRarity, number>> = Object.fromEntries(
  catalog.rarities.map((rarity) => [rarity.id, rarity.cooldown]),
) as Record<CatalogRarity, number>;

/** Шансы выпадения по редкости — нужны только для проверок, экономику не меняем. */
export const CATALOG_RARITY_DROP_CHANCE: Readonly<Record<string, number>> = Object.fromEntries(
  catalog.rarities.map((rarity) => [rarity.id, rarity.dropChance]),
);

/** Базовые характеристики каталога: 24 HP / 7 атака / 4 защита / 6 скорость. */
export const CATALOG_BASE_STATS = catalog.baseStats;

export function catalogCardsOfCharacter(characterId: string): CatalogCard[] {
  return catalog.cards.filter((card) => card.characterId === characterId);
}

/** Карта персонажа указанной редкости. В каталоге 1.5 такая карта всегда одна. */
export function catalogCardOf(characterId: string, rarity: string): CatalogCard {
  const card = catalog.cards.find(
    (candidate) => candidate.characterId === characterId && candidate.rarity === rarity,
  );
  if (!card) throw new Error(`В каталоге нет карты ${characterId}/${rarity}`);
  return card;
}

export function catalogCardById(cardId: string): CatalogCard | undefined {
  return CATALOG_CARD_BY_ID[cardId];
}
