import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { battleCardOfCharacter, type CatalogRarity } from "@/lib/battle";
import { createRng, simulateBattle, type BattleOutcome } from "@/lib/battle/engine";

/**
 * Golden-тесты боевого движка.
 *
 * Фиксируют поведение утверждённых правил v3 на конкретных сидах: если числа
 * или порядок решений изменятся, тест упадёт. Фикстура — обычный JSON, его
 * видно в диффе ревью.
 *
 * Пересобрать фикстуру можно только осознанно: `UPDATE_GOLDEN=1 npx vitest run
 * tests/battle/golden-battles.test.ts`. Любое расхождение — повод остановиться и
 * согласовать изменение правил, а не обновлять ожидания.
 */

const FIXTURE_PATH = join(dirname(fileURLToPath(import.meta.url)), "fixtures", "golden-battles.json");

type TeamSetup = { characterIds: [string, string, string]; rarity: CatalogRarity };

type GoldenBattle = {
  id: string;
  teamA: TeamSetup;
  teamB: TeamSetup;
  seed: string;
  outcome: {
    winner: number | "draw";
    rounds: number;
    actions: number;
    endedBy: "wipe" | "cap";
    deaths: number;
    firstDeathRound: number | null;
    maxHit: number;
    hpLeftPct: [number, number];
    resourceLeft: [number, number];
    resourceWasted: [number, number];
    fighters: Array<{
      uid: string;
      side: 0 | 1;
      characterId: string;
      cardId: string;
      hp: number;
      alive: boolean;
      turns: number;
      basicUses: number;
      specialUses: number;
      damageDealt: number;
      damageTaken: number;
      healingDone: number;
      kills: number;
    }>;
  };
};

type GoldenAggregate = {
  battles: number;
  side0Wins: number;
  side1Wins: number;
  draws: number;
  finishedByCap: number;
  averageRounds: number;
  averageActions: number;
};

type GoldenFixture = {
  engine: string;
  rules: string;
  generatedWith: string;
  battles: GoldenBattle[];
  aggregate: GoldenAggregate;
};

const TEAM_A: [string, string, string] = ["sergey_feoktistov", "gleb_kozlenko", "danila_polushin"];
const TEAM_B: [string, string, string] = ["nikita_yudaev", "anton_mosalev", "mikhail_sokolov"];
const MIRROR: [string, string, string] = ["sergey_feoktistov", "anton_mosalev", "danila_polushin"];

const round = (value: number, digits = 2): number => {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

const roundPair = (pair: [number, number], digits = 2): [number, number] => [round(pair[0], digits), round(pair[1], digits)];

function spec(characterId: string, rarity: CatalogRarity) {
  const card = battleCardOfCharacter(characterId, rarity);
  return { characterId: card.characterId, cardId: card.id };
}

function runBattle(teamA: TeamSetup, teamB: TeamSetup, seed: string): BattleOutcome {
  const a = teamA.characterIds.map((characterId) => spec(characterId, teamA.rarity));
  const b = teamB.characterIds.map((characterId) => spec(characterId, teamB.rarity));
  return simulateBattle(a, b, createRng(seed));
}

function summarize(id: string, teamA: TeamSetup, teamB: TeamSetup, seed: string): GoldenBattle {
  const outcome = runBattle(teamA, teamB, seed);
  return {
    id,
    teamA,
    teamB,
    seed,
    outcome: {
      winner: outcome.winner,
      rounds: outcome.rounds,
      actions: outcome.actions,
      endedBy: outcome.endedBy,
      deaths: outcome.deaths,
      firstDeathRound: outcome.firstDeathRound,
      maxHit: round(outcome.maxHit),
      hpLeftPct: roundPair(outcome.hpLeftPct),
      resourceLeft: roundPair(outcome.resourceLeft),
      resourceWasted: roundPair(outcome.resourceWasted),
      fighters: outcome.fighters.map((fighter) => ({
        uid: fighter.uid,
        side: fighter.side,
        characterId: fighter.characterId,
        cardId: fighter.cardId,
        hp: fighter.hp,
        alive: fighter.alive,
        turns: fighter.stats.turns,
        basicUses: fighter.stats.basicUses,
        specialUses: fighter.stats.specialUses,
        damageDealt: fighter.stats.damageDealt,
        damageTaken: fighter.stats.damageTaken,
        healingDone: fighter.stats.healingDone,
        kills: fighter.stats.kills,
      })),
    },
  };
}

function buildBattles(): GoldenBattle[] {
  const battles: GoldenBattle[] = [];
  for (const rarity of ["common", "legendary"] as const) {
    for (let index = 1; index <= 4; index++) {
      battles.push(
        summarize(
          `balance-${rarity}-${index}`,
          { characterIds: TEAM_A, rarity },
          { characterIds: TEAM_B, rarity },
          `golden-${rarity}-${index}`,
        ),
      );
    }
  }
  for (let index = 1; index <= 2; index++) {
    battles.push(
      summarize(
        `mirror-legendary-${index}`,
        { characterIds: MIRROR, rarity: "legendary" },
        { characterIds: MIRROR, rarity: "legendary" },
        `golden-mirror-${index}`,
      ),
    );
  }
  return battles;
}

function buildAggregate(): GoldenAggregate {
  const battles = 120;
  let side0Wins = 0;
  let side1Wins = 0;
  let draws = 0;
  let finishedByCap = 0;
  let rounds = 0;
  let actions = 0;
  const teamA: TeamSetup = { characterIds: MIRROR, rarity: "legendary" };
  const teamB: TeamSetup = { characterIds: MIRROR, rarity: "legendary" };
  for (let index = 1; index <= battles; index++) {
    const outcome = runBattle(teamA, teamB, `aggregate-${index}`);
    if (outcome.winner === 0) side0Wins += 1;
    else if (outcome.winner === 1) side1Wins += 1;
    else draws += 1;
    if (outcome.endedBy === "cap") finishedByCap += 1;
    rounds += outcome.rounds;
    actions += outcome.actions;
  }
  return {
    battles,
    side0Wins,
    side1Wins,
    draws,
    finishedByCap,
    averageRounds: round(rounds / battles),
    averageActions: round(actions / battles),
  };
}

function readFixture(): GoldenFixture | null {
  if (!existsSync(FIXTURE_PATH)) return null;
  return JSON.parse(readFileSync(FIXTURE_PATH, "utf8")) as GoldenFixture;
}

describe("боевой движок v3 — golden-тесты", () => {
  const shouldUpdate = process.env.UPDATE_GOLDEN === "1";
  const actual: GoldenFixture = {
    engine: "v3",
    rules: "team 3x3, balanced policy, default cooldown resource, maxRounds 10",
    generatedWith: "tests/battle/golden-battles.test.ts",
    battles: buildBattles(),
    aggregate: buildAggregate(),
  };

  if (shouldUpdate) {
    mkdirSync(dirname(FIXTURE_PATH), { recursive: true });
    writeFileSync(FIXTURE_PATH, `${JSON.stringify(actual, null, 2)}\n`, "utf8");
  }

  it("фикстура существует и не пустая", () => {
    const fixture = readFixture();
    expect(fixture).not.toBeNull();
    expect(fixture?.battles.length).toBeGreaterThan(0);
    expect(fixture?.battles.every((battle) => battle.outcome.rounds > 0)).toBe(true);
  });

  it("результаты боёв совпадают с зафиксированным эталоном", () => {
    const fixture = readFixture();
    expect(fixture?.battles).toEqual(actual.battles);
  });

  it("агрегированная статистика зеркальных боёв не изменилась", () => {
    const fixture = readFixture();
    expect(fixture?.aggregate).toEqual(actual.aggregate);
  });

  it("бой детерминирован: тот же сид даёт тот же результат", () => {
    const first = runBattle({ characterIds: TEAM_A, rarity: "legendary" }, { characterIds: TEAM_B, rarity: "legendary" }, "determinism");
    const second = runBattle({ characterIds: TEAM_A, rarity: "legendary" }, { characterIds: TEAM_B, rarity: "legendary" }, "determinism");
    expect(second).toEqual(first);
  });

  it("разные сиды дают разные бои", () => {
    const first = runBattle({ characterIds: TEAM_A, rarity: "legendary" }, { characterIds: TEAM_B, rarity: "legendary" }, "seed-a");
    const second = runBattle({ characterIds: TEAM_A, rarity: "legendary" }, { characterIds: TEAM_B, rarity: "legendary" }, "seed-b");
    expect(second).not.toEqual(first);
  });

  it("генератор случайных чисел воспроизводим", () => {
    const sequence = (seed: string) => {
      const rng = createRng(seed);
      return Array.from({ length: 5 }, () => rng());
    };
    expect(sequence("seed-x")).toEqual(sequence("seed-x"));
    expect(sequence("seed-x")).not.toEqual(sequence("seed-y"));
  });
});
