import { afterEach, describe, expect, it } from "vitest";
import { RULES } from "../../tools/battle-sim-v3/config";
import {
  assertUniqueCharacters,
  cardSpec,
  createRng,
  createSession,
  randomTeam,
  sessionApply,
  sessionAuto,
  sessionNextActor,
  sessionOutcome,
  setDecisionRecorder,
  simulate,
  simulateBattle,
  simulateBattleMeter,
  team,
} from "../../tools/battle-sim-v3/engine";

const squadA = () => team(["anton_mosalev", "danila_polushin", "nikita_bogadov"]);
const squadB = () => team(["vanya_dyba", "mikhail_sokolov", "nikita_yudaev"]);

afterEach(() => {
  setDecisionRecorder(null);
  RULES.maxPerRole = 2;
  RULES.allowDuplicates = false;
});

describe("battle system v3 — модель хода", () => {
  it("индивидуальная шкала завершает бой и не даёт перевеса стороне", () => {
    const rng = createRng("meter-test");
    let wins = 0;
    let rounds = 0;
    const battles = 400;
    for (let index = 0; index < battles; index++) {
      const outcome = simulateBattleMeter(randomTeam(rng), randomTeam(rng), rng);
      if (outcome.winner === 0) wins += 1;
      rounds += outcome.rounds;
      expect(outcome.actions).toBeGreaterThan(0);
      expect(outcome.rounds).toBeLessThanOrEqual(RULES.maxRounds);
    }
    const rate = (wins / battles) * 100;
    expect(rate).toBeGreaterThan(42);
    expect(rate).toBeLessThan(58);
    expect(rounds / battles).toBeLessThan(RULES.maxRounds);
  });

  it("быстрая сторона получает больше действий только в модели со шкалой", () => {
    const variants: Array<[string, typeof simulateBattle]> = [
      ["slots", simulateBattle],
      ["meter", simulateBattleMeter],
    ];
    const ratios = new Map<string, number>();
    for (const [name, run] of variants) {
      const rng = createRng(`speed-${name}`);
      let fastTurns = 0;
      let slowTurns = 0;
      for (let index = 0; index < 150; index++) {
        const outcome = run(randomTeam(rng), randomTeam(rng), rng, { speedBias: [1.2, 1] });
        for (const fighter of outcome.fighters) {
          if (fighter.side === 0) fastTurns += fighter.stats.turns;
          else slowTurns += fighter.stats.turns;
        }
      }
      ratios.set(name, fastTurns / slowTurns);
    }
    const slots = ratios.get("slots") ?? 0;
    const meter = ratios.get("meter") ?? 0;
    expect(slots).toBeGreaterThan(0.98);
    expect(slots).toBeLessThan(1.05);
    expect(meter).toBeGreaterThan(1.2);
  });
});

describe("battle system v3 — пошаговый режим", () => {
  it("сессия даёт тот же исход, что и обычный прогон", () => {
    const direct = simulateBattle(squadA(), squadB(), createRng("session-seed"));
    const session = createSession(squadA(), squadB(), "session-seed");
    let guard = 0;
    while (guard++ < 200) {
      const actor = sessionNextActor(session);
      if (!actor) break;
      sessionApply(session, sessionAuto(session));
    }
    const viaSession = sessionOutcome(session);
    expect(viaSession.winner).toBe(direct.winner);
    expect(viaSession.rounds).toBe(direct.rounds);
    expect(viaSession.actions).toBe(direct.actions);
  });

  it("сессия всегда заканчивается и не зацикливается", () => {
    for (let seed = 0; seed < 20; seed++) {
      const session = createSession(squadA(), squadB(), seed);
      let steps = 0;
      while (steps < 200) {
        const actor = sessionNextActor(session);
        if (!actor) break;
        sessionApply(session, sessionAuto(session));
        steps += 1;
      }
      expect(steps).toBeLessThan(200);
      expect(session.finished).toBe(true);
    }
  });
});

describe("battle system v3 — политика planner", () => {
  it("доводит бой до конца и не ломает правила", () => {
    const outcome = simulateBattle(squadA(), squadB(), createRng("planner"), { policies: ["planner", "balanced"] });
    expect(["wipe", "cap"]).toContain(outcome.endedBy);
    expect(outcome.actions).toBeGreaterThan(0);
  });

  it("на зеркальных составах планёр не слабее базового ИИ", () => {
    const rng = createRng("planner-mirror");
    let plannerWins = 0;
    const battles = 200;
    for (let index = 0; index < battles; index++) {
      const squad = randomTeam(rng);
      const outcome = simulateBattle(squad, squad, createRng(`mirror-${index}`), { policies: ["planner", "balanced"] });
      if (outcome.winner === 0) plannerWins += 1;
    }
    expect(plannerWins / battles).toBeGreaterThan(0.5);
  });
});

describe("battle system v3 — запись решений", () => {
  it("хук анализа получает примеры с идентификатором карты", () => {
    const samples: Array<{ cardId: string; specialUtility: number }> = [];
    setDecisionRecorder((sample) => samples.push({ cardId: sample.cardId, specialUtility: sample.specialUtility }));
    simulate({ mode: "random", battles: 30, seed: "recorder", rarity: "legendary" });
    setDecisionRecorder(null);
    expect(samples.length).toBeGreaterThan(0);
    expect(samples.every((sample) => typeof sample.cardId === "string" && sample.cardId.length > 0)).toBe(true);
    expect(samples.some((sample) => Number.isFinite(sample.specialUtility))).toBe(true);
  });
});

describe("battle system v3 — варианты правил для экспериментов", () => {
  it("лимит роли можно поднять только флагом", () => {
    const threeStrikers = [cardSpec("anton_mosalev"), cardSpec("gleb_kozlenko"), cardSpec("vanya_dyba")];
    expect(() => assertUniqueCharacters(threeStrikers)).toThrow(/больше 2 карт роли/);
    RULES.maxPerRole = 3;
    expect(() => assertUniqueCharacters(threeStrikers)).not.toThrow();
  });

  it("копии персонажа запрещены, пока не включён allowDuplicates", () => {
    const withCopy = [cardSpec("anton_mosalev"), cardSpec("anton_mosalev", "epic"), cardSpec("danila_polushin")];
    expect(() => assertUniqueCharacters(withCopy)).toThrow(/одна карта на персонажа/);
    RULES.allowDuplicates = true;
    expect(() => assertUniqueCharacters(withCopy)).not.toThrow();
  });
});
