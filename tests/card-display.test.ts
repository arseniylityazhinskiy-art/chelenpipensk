import { expect, test } from "vitest";
import catalog from "@/lib/catalog.json";
import { cards } from "@/lib/characters";
import { CARDS_V11, CARD_V11_BY_ID } from "@/lib/battle/v11/cards";

test("all battle names match the registered cards", () => {
  expect(catalog.cards.filter(c => CARD_V11_BY_ID[c.id]?.name !== c.name).map(c => c.id)).toEqual([]);
});

test("card details use v1.1 stats and abilities", () => {
  expect(cards).toHaveLength(80);
  expect(new Set(cards.map(c => c.id)).size).toBe(80);
  expect(CARDS_V11).toHaveLength(80);
  expect(CARDS_V11.flatMap(c => c.ability.steps)).toHaveLength(116);
  for (const card of cards) {
    const registered = catalog.cards.find(c => c.id === card.id)!;
    const { hp, atk, spd, ability } = CARD_V11_BY_ID[card.id];
    const { id, name, rarity, characterId, characterName } = registered;
    const identity = { id, name, rarity, characterId, characterName };
    expect(card).toMatchObject(identity);
    expect(CARD_V11_BY_ID[id]).toMatchObject(identity);
    expect(card.stats).toEqual({ hp, attack: atk, speed: spd });
    expect(card.ability).toMatchObject(ability);
    expect(card.ability.text).not.toBe(registered.ability.text);
  }
});

test("every displayed step keeps its effect, target, amount and order", () => {
  const targets = {
    enemy: "Выбранный враг", enemies: "Все живые враги", ally: "Выбранный союзник (можно себя)",
    allies: "Все живые союзники, включая себя", self: "Сам персонаж",
  };
  for (const card of cards) {
    const parts = card.ability.text.split(" → ");
    const steps = CARD_V11_BY_ID[card.id].ability.steps;
    expect(parts).toHaveLength(steps.length);
    steps.forEach(({ target, kind, value }, i) => {
      const expected = {
        damage: `${value} урона`, heal: `лечение на ${value} HP`, shield: `щит ${value} до поглощения`,
        burn: "горение, 2 урона", poison: "яд, 1 стак, 1 ед. урона за каждый стак", regen: "регенерация, +3 HP",
        atkup: `ATK +${value}`, spdup: `SPD +${value}`, weaken: "ATK −2", slow: "SPD −2",
      };
      expect(parts[i].startsWith(`${targets[target]} — ${expected[kind]}`), card.id).toBe(true);
      if (!["damage", "heal", "shield"].includes(kind)) {
        expect(parts[i]).toContain("2 собственных хода цели");
        expect(parts[i]).toContain(kind === "poison"
          ? "повтор добавляет +1 стак (до 3 стаков) и обновляет срок"
          : "не суммируется; повтор обновляет срок");
      }
    });
  }
});

test.each([
  ["C005", /союзники.*SPD \+2.*→ Все живые враги — горение/],
  ["C009", /7 урона → Выбранный враг — горение/],
  ["C021", /щит 5.*→ .*SPD \+2/],
  ["C022", /щит 5.*→ .*ATK \+2/],
  ["C063", /ATK \+2/],
  ["C065", /Выбранный союзник \(можно себя\) — SPD \+2.*→ Выбранный враг — SPD −2/],
  ["C072", /щит 5.*→ .*SPD \+3/],
  ["C073", /SPD \+2/],
  ["C080", /лечение на 12 HP → .*регенерация, \+3 HP/],
] as const)("%s ability", (id, pattern) => {
  expect(cards.find(card => card.id === id)?.ability.text).toMatch(pattern);
});
