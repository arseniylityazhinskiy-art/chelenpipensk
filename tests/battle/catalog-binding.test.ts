import { describe, expect, it } from "vitest";
import catalog from "@/lib/catalog.json";
import {
  CATALOG_BASE_STATS,
  CATALOG_RARITY_COOLDOWN,
  CATALOG_VERSION,
  assertApprovedBattleCatalog,
  validateBattleCatalog,
} from "@/lib/battle";
import { CARDS, CHARACTERS, RARITY_COOLDOWN, RULES, cardOf, validateConfig } from "@/lib/battle/config";

/**
 * Связка «утверждённый каталог 1.5 ↔ боевая конфигурация v3».
 *
 * Проверяем, что бой использует реальные карты каталога, а не синтетические
 * идентификаторы, и что правила (перезарядка, состав команды, характеристики)
 * не разъехались с каталогом. Экономика и шансы выпадения здесь не меняются и
 * только читаются для сверки.
 */

describe("боевой каталог: связка с lib/catalog.json", () => {
  it("версия каталога и сторож целостности согласованы", () => {
    expect(CATALOG_VERSION).toBe("1.5");
    expect(validateBattleCatalog()).toEqual([]);
    expect(validateConfig()).toEqual([]);
    expect(() => assertApprovedBattleCatalog()).not.toThrow();
  });

  it("в бою ровно 16 персонажей и 80 карт каталога", () => {
    expect(CHARACTERS).toHaveLength(16);
    expect(CARDS).toHaveLength(80);
    // Порядок карт боя задаёт порядок персонажей в конфигурации, состав — каталог.
    expect(CARDS.map((card) => card.id).sort()).toEqual(catalog.cards.map((card) => card.id).sort());
    expect(CARDS.every((card) => /^C\d{3}$/.test(card.id))).toBe(true);
  });

  it("названия, персонажи и редкости боевых карт совпадают с каталогом", () => {
    for (const catalogCard of catalog.cards) {
      const battleCard = CARDS.find((card) => card.id === catalogCard.id);
      expect(battleCard, catalogCard.id).toBeDefined();
      expect(battleCard?.name).toBe(catalogCard.name);
      expect(battleCard?.characterId).toBe(catalogCard.characterId);
      expect(battleCard?.rarity).toBe(catalogCard.rarity);
      expect(battleCard?.ability.name).toBe(catalogCard.name);
      expect(battleCard?.ability.cardId).toBe(catalogCard.id);
    }
  });

  it("перезарядка способностей совпадает с каталогом", () => {
    expect(CATALOG_RARITY_COOLDOWN).toEqual({
      common: 2,
      uncommon: 2,
      rare: 3,
      epic: 3,
      legendary: 4,
    });
    expect(RARITY_COOLDOWN).toEqual(CATALOG_RARITY_COOLDOWN);
    for (const card of CARDS) {
      expect(card.ability.cooldown, card.id).toBe(CATALOG_RARITY_COOLDOWN[card.rarity]);
    }
  });

  it("базовые характеристики каталога не изменились", () => {
    expect(CATALOG_BASE_STATS).toEqual({ hp: 24, attack: 7, defense: 4, speed: 6 });
  });

  it("каждая карта имеет непустую способность и описание", () => {
    for (const card of CARDS) {
      expect(card.ability.steps.length, card.id).toBeGreaterThan(0);
      expect(card.ability.text.length, card.id).toBeGreaterThan(3);
    }
    const texts = new Set(CARDS.map((card) => card.ability.text));
    expect(texts.size).toBeGreaterThan(40);
  });

  it("carдOf возвращает карту соответствующей редкости", () => {
    for (const character of CHARACTERS) {
      for (const rarity of ["common", "uncommon", "rare", "epic", "legendary"] as const) {
        const card = cardOf(character.id, rarity);
        expect(card.characterId).toBe(character.id);
        expect(card.rarity).toBe(rarity);
      }
    }
    expect(() => cardOf("unknown_character", "common")).toThrow();
  });

  it("характеристики персонажей остаются в утверждённых диапазонах", () => {
    for (const character of CHARACTERS) {
      expect(character.hp, character.id).toBeGreaterThanOrEqual(700);
      expect(character.hp, character.id).toBeLessThanOrEqual(1300);
      expect(character.speed, character.id).toBeGreaterThanOrEqual(90);
      expect(character.speed, character.id).toBeLessThanOrEqual(140);
    }
  });

  it("правила команды не изменились: 3 карты, не больше двух одной роли", () => {
    expect(RULES.teamSize).toBe(3);
    expect(RULES.maxPerRole).toBe(2);
    expect(RULES.allowDuplicates).toBe(false);
    expect(RULES.maxRounds).toBe(10);
  });
});
