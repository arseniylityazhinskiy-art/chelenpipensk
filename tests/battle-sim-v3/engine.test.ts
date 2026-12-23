import { describe, expect, it } from "vitest";
import { CARDS, CHARACTERS, RARITY_COOLDOWN, ROLES, RULES, abilityProfile, cardOf, describeAbility, validateConfig } from "../../tools/battle-sim-v3/config";
import {
  CHARACTER_IDS,
  assertUniqueCharacters,
  cardSpec,
  createRng,
  randomTeam,
  simulate,
  simulateBattle,
  team,
} from "../../tools/battle-sim-v3/engine";

const legacy = (characterId: string) => cardSpec(characterId, "legendary");

describe("battle system v3 — конфигурация", () => {
  it("покрывает 16 персонажей и 80 карт без ошибок", () => {
    expect(validateConfig()).toEqual([]);
    expect(CHARACTERS).toHaveLength(16);
    expect(CARDS).toHaveLength(80);
    for (const character of CHARACTERS) {
      expect(CARDS.filter((card) => card.characterId === character.id)).toHaveLength(5);
    }
  });

  it("версии одной карты не дублируют друг друга", () => {
    for (const character of CHARACTERS) {
      const texts = ["common", "uncommon", "rare", "epic", "legendary"].map((rarity) =>
        describeAbility(cardOf(character.id, rarity as never).ability.steps),
      );
      expect(new Set(texts).size).toBe(5);
    }
  });

  it("способности не сводятся к чистому урону", () => {
    const profile = abilityProfile();
    expect(profile.total).toBe(80);
    expect(profile.damage).toBeLessThan(profile.total / 2);
    expect(profile.mixed).toBeGreaterThan(profile.total / 2);
    expect(profile.control).toBeGreaterThan(20);
    const texts = CARDS.map((card) => card.ability.text);
    expect(new Set(texts).size).toBeGreaterThanOrEqual(70);
  });

  it("чем сильнее карта, тем длиннее перезарядка", () => {
    expect(RARITY_COOLDOWN.legendary).toBeGreaterThanOrEqual(RARITY_COOLDOWN.common);
    expect(RARITY_COOLDOWN.legendary).toBeLessThanOrEqual(RULES.maxRounds);
    expect(RARITY_COOLDOWN.common).toBeGreaterThanOrEqual(1);
  });

  it("у каждой роли есть понятная пассивная функция", () => {
    for (const role of Object.keys(ROLES) as Array<keyof typeof ROLES>) {
      expect(ROLES[role].passive.length).toBeGreaterThan(0);
      expect(ROLES[role].passiveText.length).toBeGreaterThan(10);
    }
  });
});

describe("battle system v3 — правила команды", () => {
  it("запрещает вторую карту того же персонажа", () => {
    const doubleTeam = [legacy("anton_mosalev"), cardSpec("anton_mosalev", "epic"), legacy("gleb_kozlenko")];
    expect(() => assertUniqueCharacters(doubleTeam)).toThrow(/одна карта на персонажа/);
  });

  it("запрещает больше двух карт одной роли", () => {
    const tripleStrikers = [legacy("anton_mosalev"), legacy("timur_golubenkov"), legacy("gleb_kozlenko")];
    expect(() => assertUniqueCharacters(tripleStrikers)).toThrow(/больше 2 карт роли/);
  });

  it("принимает легальный состав из трёх разных персонажей", () => {
    expect(() => assertUniqueCharacters(team(["anton_mosalev", "danila_polushin", "nikita_bogadov"]))).not.toThrow();
  });

  it("случайная команда всегда проходит проверку правил", () => {
    const rng = createRng("team-rules");
    for (let i = 0; i < 200; i++) {
      expect(() => assertUniqueCharacters(randomTeam(rng))).not.toThrow();
    }
  });
});

describe("battle system v3 — движок", () => {
  const teamA = () => team(["anton_mosalev", "danila_polushin", "nikita_bogadov"]);
  const teamB = () => team(["vanya_dyba", "mikhail_sokolov", "nikita_yudaev"]);
  const battle = () => simulateBattle(teamA(), teamB(), createRng("determinism"));

  it("детерминирован: одинаковый seed даёт одинаковый бой", () => {
    const first = battle();
    const second = battle();
    expect(first.rounds).toBe(second.rounds);
    expect(first.actions).toBe(second.actions);
    expect(first.hpLeftPct).toEqual(second.hpLeftPct);
    expect(first.winner).toBe(second.winner);
  });

  it("не длится дольше лимита раундов и всегда заканчивается", () => {
    for (let seed = 0; seed < 40; seed++) {
      const result = simulateBattle(teamA(), teamB(), createRng(seed));
      expect(result.rounds).toBeLessThanOrEqual(RULES.maxRounds);
      expect(result.winner === 0 || result.winner === 1 || result.winner === "draw").toBe(true);
      expect(result.actions).toBeGreaterThan(0);
    }
  });

  it("использует способности, а не только базовую атаку", () => {
    const result = simulate({ mode: "random", battles: 1500, seed: "decisions" });
    const turns = result.decisions.specials + result.decisions.basics;
    const specialShare = (result.decisions.specials / turns) * 100;
    expect(specialShare).toBeGreaterThan(15);
    expect(specialShare).toBeLessThan(60);
    expect(result.decisions.specialOffers).toBeGreaterThan(turns * 0.2);
  });

  it("держит бой в пределах 3–5 минут и почти не уходит в лимит раундов", () => {
    const result = simulate({ mode: "random", battles: 2000, seed: "duration" });
    const minutes = (result.avgActions * RULES.secondsPerAction) / 60;
    expect(minutes).toBeGreaterThan(2.5);
    expect(minutes).toBeLessThan(5);
    expect((result.endedByCap / result.battles) * 100).toBeLessThan(6);
    expect(result.draws / result.battles).toBeLessThan(0.01);
  });

  it("скорость даёт небольшой перевес, но не решает бой", () => {
    const at = (bias: number) => {
      const rng = createRng(`speed-${bias}`);
      let wins = 0;
      const battles = 800;
      for (let i = 0; i < battles; i++) {
        const left = randomTeam(rng);
        const right = randomTeam(rng);
        const outcome = simulateBattle(left, right, rng, { speedBias: [bias, 1] });
        if (outcome.winner === 0) wins += 1;
      }
      return wins / battles;
    };
    const slow = at(0.85);
    const even = at(1);
    const fast = at(1.15);
    expect(slow).toBeGreaterThan(0.34);
    expect(fast).toBeLessThan(0.66);
    expect(fast).toBeGreaterThan(slow);
    expect(Math.abs(even - 0.5)).toBeLessThan(0.08);
  });

  it("персонажи при равной редкости укладываются в узкий коридор", () => {
    const result = simulate({ mode: "random", battles: 3000, seed: "balance", rarity: "legendary" });
    const rates = Object.values(result.characters)
      .map((row) => (row.wins / row.appearances) * 100)
      .sort((a, b) => a - b);
    expect(rates[0]).toBeGreaterThan(42);
    expect(rates[rates.length - 1]).toBeLessThan(58);
    expect(rates[rates.length - 1] - rates[0]).toBeLessThan(12);
    expect(Object.keys(result.characters)).toHaveLength(CHARACTER_IDS.length);
  });
});
