import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { CARDS, CHARACTERS, EFFECTS, RARITY_COOLDOWN, ROLES, RULES } from "@/lib/battle/config";

/**
 * Отпечаток утверждённых боевых правил v3.
 *
 * Хеш считается по всем числам и структурам, которые влияют на бой: правила,
 * эффекты, роли, перезарядка, характеристики персонажей, базовые атаки и
 * способности всех 80 карт. Любое изменение правил ломает тест.
 *
 * Эталонное значение получено из tools/battle-sim-v3/config.ts: отпечаток
 * перенесённой конфигурации совпадает с экспериментальной, то есть перенос не
 * изменил ни одного правила и результаты симуляций остаются применимыми.
 */

const APPROVED_RULES_FINGERPRINT = "6ab4e26f67a1ebbe382c55975b2c242e7f3e74034fd251f1cf24a4aef134da4d";

type FingerprintInput = {
  rules: unknown;
  effects: unknown;
  roles: unknown;
  cooldown: unknown;
  characters: Array<{
    id: string;
    role: string;
    hp: number;
    attack: number;
    defense: number;
    speed: number;
    basicName: string;
    basicSteps: unknown;
  }>;
  cards: Array<{ characterId: string; rarity: string; name: string; cooldown: number; steps: unknown }>;
};

function fingerprintInput(): FingerprintInput {
  return {
    rules: RULES,
    effects: EFFECTS,
    roles: ROLES,
    cooldown: RARITY_COOLDOWN,
    characters: CHARACTERS.map((character) => ({
      id: character.id,
      role: character.role,
      hp: character.hp,
      attack: character.attack,
      defense: character.defense,
      speed: character.speed,
      basicName: character.basicName,
      basicSteps: character.basicSteps,
    })).sort((left, right) => left.id.localeCompare(right.id)),
    cards: CARDS.map((card) => ({
      characterId: card.characterId,
      rarity: card.rarity,
      name: card.name,
      cooldown: card.ability.cooldown,
      steps: card.ability.steps,
    })).sort((left, right) => `${left.characterId}:${left.rarity}`.localeCompare(`${right.characterId}:${right.rarity}`)),
  };
}

function fingerprint(): string {
  return createHash("sha256").update(JSON.stringify(fingerprintInput())).digest("hex");
}

describe("утверждённые правила боя v3", () => {
  it("отпечаток правил совпадает с утверждённым", () => {
    expect(fingerprint()).toBe(APPROVED_RULES_FINGERPRINT);
  });

  it("отпечаток покрывает все 16 персонажей и 80 карт", () => {
    const input = fingerprintInput();
    expect(input.characters).toHaveLength(16);
    expect(input.cards).toHaveLength(80);
    // Названия карт тоже входят в отпечаток: подмена карты каталога его изменит.
    expect(new Set(input.cards.map((card) => card.name)).size).toBeGreaterThan(40);
  });

  it("ключевые числа правил на месте", () => {
    expect(RULES.teamSize).toBe(3);
    expect(RULES.maxRounds).toBe(10);
    expect(RULES.armorConstant).toBe(300);
    expect(RULES.critChance).toBeCloseTo(0.12, 5);
    expect(RULES.critMultiplier).toBeCloseTo(1.6, 5);
    expect(RULES.resourceMode).toBe("cooldown");
    expect(RULES.resource.cost).toEqual({ common: 60, uncommon: 70, rare: 80, epic: 90, legendary: 100 });
  });
});
