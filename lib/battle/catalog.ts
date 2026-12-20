/**
 * Адаптер между утверждённым каталогом карт и боевым движком v3.
 *
 * Каталог 1.5 — единственный источник карт, персонажей и редкостей. Здесь
 * карты каталога превращаются в состав боя (`CardSpec`), проверяются правила
 * команды и целостность связки «каталог ↔ движок». Никакой экономики,
 * вероятностей выпадения и крафта модуль не касается.
 */
import {
  CATALOG_CARD_BY_ID,
  CATALOG_CARDS,
  CATALOG_CHARACTERS,
  CATALOG_RARITIES,
  CATALOG_VERSION,
  catalogCardsOfCharacter,
  type CatalogCard,
  type CatalogRarity,
} from "./catalog-cards";
import { CARD_BY_ID, CHARACTER_BY_ID, RULES, validateConfig, type CardDef } from "./config";
import { assertUniqueCharacters, type CardSpec } from "./engine";

/** Ровно одна боевая карта на каждую карту каталога. */
export function battleCardOf(cardId: string): CardDef {
  const card = CARD_BY_ID[cardId];
  if (!card) throw new Error(`Неизвестная боевая карта ${cardId}`);
  return card;
}

export function battleCardOfCharacter(characterId: string, rarity: CatalogRarity): CardDef {
  const catalogCard = catalogCardsOfCharacter(characterId).find((card) => card.rarity === rarity);
  if (!catalogCard) throw new Error(`В каталоге нет карты ${characterId}/${rarity}`);
  return battleCardOf(catalogCard.id);
}

/** Карта каталога → боец. */
export function specOfCardId(cardId: string): CardSpec {
  const card = battleCardOf(cardId);
  return { characterId: card.characterId, cardId: card.id };
}

/** Список карт каталога → состав. `undefined` в списке означает отсутствие карты. */
export function specsOfCardIds(cardIds: readonly string[]): CardSpec[] {
  return cardIds.map((cardId) => specOfCardId(cardId));
}

export type TeamBuildOptions = {
  /** Карты, которыми игрок владеет. Если передано, чужие карты отклоняются. */
  ownedCardIds?: Iterable<string>;
};

/**
 * Собирает команду из карт колоды.
 *
 * Проверки: ровно три карты, все карты существуют в каталоге 1.5, при наличии
 * `ownedCardIds` — карта принадлежит игроку, персонажи в команде не повторяются
 * и правило «не больше двух карт одной роли» соблюдено (это правило движка).
 */
export function battleTeamFromCardIds(cardIds: readonly string[], options: TeamBuildOptions = {}): CardSpec[] {
  if (cardIds.length !== RULES.teamSize) {
    throw new Error(`В команде ${cardIds.length} карт, нужно ${RULES.teamSize}`);
  }
  if (new Set(cardIds).size !== cardIds.length) {
    throw new Error("В команде повторяются карты");
  }
  const owned = options.ownedCardIds ? new Set(options.ownedCardIds) : null;
  const specs = cardIds.map((cardId) => {
    if (!CATALOG_CARD_BY_ID[cardId]) throw new Error(`Карта ${cardId} отсутствует в каталоге`);
    if (owned && !owned.has(cardId)) throw new Error(`Карта ${cardId} не принадлежит игроку`);
    return specOfCardId(cardId);
  });
  assertUniqueCharacters(specs);
  return specs;
}

export function teamCardIds(specs: readonly CardSpec[]): string[] {
  return specs.map((spec) => spec.cardId);
}

/** Карты каталога, доступные бою, в порядке каталога. */
export function battleCards(): CardDef[] {
  return CATALOG_CARDS.map((card) => battleCardOf(card.id));
}

/** Каталог карт для интерфейса: id, персонаж, редкость, название. */
export function catalogCardSummary(cardId: string): CatalogCard | undefined {
  return CATALOG_CARD_BY_ID[cardId];
}

/**
 * Полная проверка связки каталога и боевой конфигурации.
 *
 * Возвращает список проблем (пустой массив — всё в порядке). Используется
 * тестами и серверным сторожем перед стартом боя: если каталог обновили, а
 * боевые данные не пересобрали, бой должен отказать, а не подменить правила.
 */
export function validateBattleCatalog(): string[] {
  const problems: string[] = [];

  if (CATALOG_VERSION !== "1.5") problems.push(`версия каталога ${CATALOG_VERSION}, ожидается 1.5`);
  if (CATALOG_CHARACTERS.length !== 16) problems.push(`в каталоге ${CATALOG_CHARACTERS.length} персонажей, ожидается 16`);
  if (CATALOG_CARDS.length !== 80) problems.push(`в каталоге ${CATALOG_CARDS.length} карт, ожидается 80`);

  const expectedIds = Array.from({ length: 80 }, (_, index) => `C${String(index + 1).padStart(3, "0")}`);
  const actualIds = CATALOG_CARDS.map((card) => card.id);
  if (actualIds.join(",") !== expectedIds.join(",")) problems.push("идентификаторы карт каталога не совпадают с C001…C080");

  for (const character of CATALOG_CHARACTERS) {
    const cards = catalogCardsOfCharacter(character.id);
    if (cards.length !== 5) problems.push(`у ${character.id} ${cards.length} карт, ожидается 5`);
    for (const rarity of CATALOG_RARITIES) {
      const matches = cards.filter((card) => card.rarity === rarity);
      if (matches.length !== 1) problems.push(`у ${character.id} карт редкости ${rarity}: ${matches.length}, ожидается 1`);
    }
  }

  const unknownCharacters = Object.keys(CHARACTER_BY_ID).filter(
    (characterId) => !CATALOG_CHARACTERS.some((character) => character.id === characterId),
  );
  for (const characterId of unknownCharacters) problems.push(`боевой персонаж ${characterId} отсутствует в каталоге`);
  const missingCharacters = CATALOG_CHARACTERS.filter((character) => !CHARACTER_BY_ID[character.id]);
  for (const character of missingCharacters) problems.push(`персонаж каталога ${character.id} отсутствует в бою`);

  problems.push(...validateConfig());
  return problems;
}

/** Сторож каталога: бросает исключение, если боевые данные и каталог разошлись. */
export function assertApprovedBattleCatalog(): void {
  const problems = validateBattleCatalog();
  if (problems.length > 0) {
    throw new Error(`Боевая конфигурация не соответствует каталогу ${CATALOG_VERSION}: ${problems.join("; ")}`);
  }
}
