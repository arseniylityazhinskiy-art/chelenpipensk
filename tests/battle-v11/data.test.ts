import { describe, expect, it } from "vitest";
import { ORIGINAL_BY_ID as CARD_V11_BY_ID, ORIGINAL_CARDS as CARDS_V11 } from "@/lib/battle/v11/cards";

const RARITY_RANGE: Record<string, { hp: [number, number]; atk: [number, number]; spd: [number, number] }> = {
  common: { hp: [15, 20], atk: [4, 6], spd: [3, 5] },
  uncommon: { hp: [18, 25], atk: [5, 7], spd: [3, 6] },
  rare: { hp: [22, 28], atk: [6, 8], spd: [4, 7] },
  epic: { hp: [25, 32], atk: [7, 9], spd: [5, 8] },
  legendary: { hp: [28, 35], atk: [8, 10], spd: [6, 9] },
};

const COOLDOWN_BY_RARITY: Record<string, number> = {
  common: 2,
  uncommon: 2,
  rare: 3,
  epic: 3,
  legendary: 4,
};

const CATEGORIES = new Set(["Урон", "Защита", "Бафф", "Массовый бафф", "Комбо", "AoE", "Контроль", "Лечение"]);
const TARGETS = new Set(["enemy", "enemies", "ally", "allies", "self"]);

describe("боевые данные v1.1", () => {
  it("содержит ровно 80 карт C001–C080 без пропусков", () => {
    expect(CARDS_V11).toHaveLength(80);
    const ids = CARDS_V11.map((card) => card.id);
    expect(new Set(ids).size).toBe(80);
    for (let index = 1; index <= 80; index += 1) {
      expect(CARD_V11_BY_ID[`C${String(index).padStart(3, "0")}`]).toBeDefined();
    }
  });

  it("характеристики попадают в утверждённые диапазоны редкостей", () => {
    for (const card of CARDS_V11) {
      const range = RARITY_RANGE[card.rarity];
      expect(range, card.id).toBeDefined();
      if (!range) continue;
      expect(card.hp, `${card.id} hp`).toBeGreaterThanOrEqual(range.hp[0]);
      expect(card.hp, `${card.id} hp`).toBeLessThanOrEqual(range.hp[1]);
      expect(card.atk, `${card.id} atk`).toBeGreaterThanOrEqual(range.atk[0]);
      expect(card.atk, `${card.id} atk`).toBeLessThanOrEqual(range.atk[1]);
      expect(card.spd, `${card.id} spd`).toBeGreaterThanOrEqual(range.spd[0]);
      expect(card.spd, `${card.id} spd`).toBeLessThanOrEqual(range.spd[1]);
    }
  });

  it("перезарядка, стоимость, категория и цели — из утверждённого набора", () => {
    for (const card of CARDS_V11) {
      expect(card.ability.cooldown, card.id).toBe(COOLDOWN_BY_RARITY[card.rarity]);
      expect([1, 2], card.id).toContain(card.ability.cost);
      expect(CATEGORIES.has(card.ability.category), card.id).toBe(true);
      expect(card.ability.steps.length, card.id).toBeGreaterThan(0);
      expect(card.ability.steps.length, card.id).toBeLessThanOrEqual(3);
      for (const step of card.ability.steps) {
        expect(TARGETS.has(step.target), `${card.id} ${step.target}`).toBe(true);
        expect(step.value, `${card.id} ${step.kind}`).toBeGreaterThan(0);
        if (step.kind === "damage") expect(["enemy", "enemies"]).toContain(step.target);
      }
    }
  });

  it("сохраняет утверждённые значения спорных карт", () => {
    const c005 = CARD_V11_BY_ID.C005;
    expect(c005?.ability.steps).toEqual([
      { kind: "spdup", value: 2, target: "allies" },
      { kind: "burn", value: 2, target: "enemies" },
    ]);
    expect(c005?.ability.cost).toBe(2);
    expect(c005?.ability.cooldown).toBe(4);

    // C072 — специальное решение владельца: SPD +3 остаётся.
    const c072 = CARD_V11_BY_ID.C072;
    expect(c072?.ability.steps).toEqual([
      { kind: "shield", value: 5, target: "ally" },
      { kind: "spdup", value: 3, target: "ally" },
    ]);

    for (const id of ["C022", "C063"] as const) {
      const card = CARD_V11_BY_ID[id];
      expect(card?.ability.steps.some((step) => step.kind === "atkup" && step.value === 2), id).toBe(true);
    }
    for (const id of ["C073"] as const) {
      const card = CARD_V11_BY_ID[id];
      expect(card?.ability.steps.some((step) => step.kind === "spdup" && step.value === 2), id).toBe(true);
    }

    const c021 = CARD_V11_BY_ID.C021;
    expect(c021?.ability.category).toBe("Комбо");
    expect(c021?.ability.steps).toEqual([
      { kind: "shield", value: 5, target: "ally" },
      { kind: "spdup", value: 2, target: "ally" },
    ]);
    expect(CARD_V11_BY_ID.C021?.ability.cost).toBe(1);

    // Ослабление и замедление зафиксированы спецификацией как ±2.
    const c038 = CARD_V11_BY_ID.C038;
    expect(c038?.ability.steps).toEqual([
      { kind: "weaken", value: 2, target: "enemy" },
      { kind: "slow", value: 2, target: "enemy" },
    ]);

    // Массовый щит включает применяющего — проверяется движком (G1), данные это допускают.
    expect(CARD_V11_BY_ID.C058?.ability.steps).toEqual([{ kind: "shield", value: 5, target: "allies" }]);
  });
});
