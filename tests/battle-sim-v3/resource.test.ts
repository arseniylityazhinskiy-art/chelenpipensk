import { afterEach, describe, expect, it } from "vitest";
import { RULES, cardOf } from "../../tools/battle-sim-v3/config";
import {
  abilityCost,
  canUseSpecial,
  createBattleState,
  createRng,
  createSession,
  evaluateOptions,
  randomTeam,
  sessionApply,
  sessionNextActor,
  sessionAuto,
  sessionOutcome,
  setDecisionRecorder,
  simulateBattle,
  team,
} from "../../tools/battle-sim-v3/engine";

const squadA = () => team(["anton_mosalev", "danila_polushin", "nikita_bogadov"]);
const squadB = () => team(["vanya_dyba", "mikhail_sokolov", "nikita_yudaev"]);

afterEach(() => {
  setDecisionRecorder(null);
  RULES.resourceMode = "cooldown";
});

describe("battle system v3 — модели оплаты способностей", () => {
  it("по умолчанию включена перезарядка, ресурсы только заполняются стартовыми значениями", () => {
    const battle = createBattleState(squadA(), squadB(), createRng("resource-default"));
    expect(battle.resourceMode).toBe("cooldown");
    expect(battle.points).toEqual([RULES.resource.pointsStart, RULES.resource.pointsStart]);
    expect(battle.resourceWasted).toEqual([0, 0]);
    for (const fighter of battle.teams[0]) expect(fighter.energy).toBe(RULES.resource.energyStart);
    expect(battle.firstDeathSide).toBeNull();
  });

  it("стоимость способности растёт с редкостью карты", () => {
    const common = abilityCost(cardOf("anton_mosalev", "common").ability);
    const legendary = abilityCost(cardOf("anton_mosalev", "legendary").ability);
    expect(common).toBe(RULES.resource.cost.common);
    expect(legendary).toBe(RULES.resource.cost.legendary);
    expect(common).toBeLessThan(legendary);
  });

  it("энергия копится базовой атакой и тратится способностью", () => {
    const session = createSession(squadA(), squadB(), "energy-flow", {
      resourceMode: "energy",
      policies: ["balanced", "balanced"],
    });
    let gains = 0;
    let spends = 0;
    for (let guard = 0; guard < 400; guard++) {
      const actor = sessionNextActor(session);
      if (!actor) break;
      const before = actor.energy;
      const decision = sessionAuto(session);
      sessionApply(session, decision);
      if (decision.special) {
        expect(actor.energy).toBeLessThan(before);
        expect(actor.energy).toBeGreaterThanOrEqual(0);
        spends += 1;
      } else if (actor.energy > before) {
        expect(actor.energy).toBe(Math.min(RULES.resource.energyCap, before + RULES.resource.energyGain));
        gains += 1;
      }
      expect(actor.energy).toBeLessThanOrEqual(RULES.resource.energyCap);
    }
    expect(gains).toBeGreaterThan(0);
    expect(spends).toBeGreaterThan(0);
  });

  it("тактические очки общие для команды и не превышают потолок", () => {
    const session = createSession(squadA(), squadB(), "points-flow", { resourceMode: "points" });
    const battle = session.battle;
    expect(battle.points[0]).toBe(RULES.resource.pointsStart);
    battle.points[0] = RULES.resource.cost.common; // синтетический запас для проверки траты
    let guard = 0;
    let used = 0;
    while (guard++ < 24 && battle.winner === null) {
      const actor = sessionNextActor(session);
      if (!actor) break;
      const target = battle.teams[actor.side === 0 ? 1 : 0].find((fighter) => fighter.alive) ?? undefined;
      if (!target) break;
      const special = actor.side === 0 && canUseSpecial(battle, actor);
      const poolBefore = battle.points[actor.side];
      sessionApply(session, { ability: special ? actor.special : actor.basic, special, target });
      if (special) used += 1;
      expect(battle.points[0]).toBeLessThanOrEqual(RULES.resource.pointsCap);
      expect(battle.points[1]).toBeLessThanOrEqual(RULES.resource.pointsCap);
      if (!special && actor.side === 0) {
        expect(battle.points[0]).toBe(Math.min(RULES.resource.pointsCap, poolBefore + RULES.resource.pointsGain));
      }
    }
    expect(used).toBeGreaterThan(0);
  });

  it("в ресурсном режиме исход содержит остаток и потери ресурса", () => {
    const rng = createRng("resource-outcome");
    const outcome = simulateBattle(randomTeam(rng), randomTeam(rng), rng, { resourceMode: "energy" });
    expect(outcome.resourceMode).toBe("energy");
    expect(outcome.resourceLeft).toHaveLength(2);
    expect(outcome.resourceWasted).toHaveLength(2);
    expect(outcome.resourceWasted[0]).toBeGreaterThanOrEqual(0);
    expect(outcome.actions).toBeGreaterThan(0);
  });

  it("зеркальные составы в ресурсном режиме не дают системного перевеса стороне", () => {
    const rng = createRng("resource-mirror");
    let wins = 0;
    const battles = 300;
    for (let index = 0; index < battles; index++) {
      const squad = randomTeam(rng);
      const outcome = simulateBattle(squad, squad.map((spec) => ({ ...spec })), rng, { resourceMode: "points" });
      if (outcome.winner === 0) wins += 1;
      expect(outcome.rounds).toBeLessThanOrEqual(RULES.maxRounds);
    }
    const rate = (wins / battles) * 100;
    expect(rate).toBeGreaterThan(42);
    expect(rate).toBeLessThan(58);
  });

  it("ресурсная политика действительно выбирает способности, когда они доступны", () => {
    let offers = 0;
    let chosen = 0;
    let affordable = 0;
    setDecisionRecorder((sample) => {
      if (sample.side !== 0) return;
      offers += 1;
      if (sample.chosenSpecial) chosen += 1;
      if (sample.cost != null && sample.resource != null && sample.resource >= sample.cost) affordable += 1;
    });
    const rng = createRng("resource-policy");
    for (let index = 0; index < 80; index++) {
      const squad = randomTeam(rng);
      simulateBattle(squad, squad.map((spec) => ({ ...spec })), rng, {
        resourceMode: "energy",
        policies: ["resource", "balanced"],
      });
    }
    setDecisionRecorder(null);
    expect(offers).toBeGreaterThan(0);
    expect(affordable).toBeGreaterThan(0);
    expect(chosen / offers).toBeGreaterThan(0.3);
  });

  it("оценка вариантов предлагает и базовую атаку, и способность", () => {
    const battle = createBattleState(squadA(), squadB(), createRng("resource-options"), { resourceMode: "energy" });
    const actor = battle.teams[0][0];
    battle.points[0] = RULES.resource.pointsCap;
    actor.energy = RULES.resource.energyCap;
    actor.cooldown = 0;
    const options = evaluateOptions(battle, actor);
    expect(options.length).toBeGreaterThan(1);
    expect(options.some((option) => option.kind === "basic")).toBe(true);
    expect(options.some((option) => option.kind === "special")).toBe(true);
    expect(options.find((option) => option.kind === "special")?.affordable).toBe(true);
  });

  it("исход боя детерминирован при одинаковом seed", () => {
    const first = simulateBattle(squadA(), squadB(), createRng("resource-determinism"), { resourceMode: "points" });
    const second = simulateBattle(squadA(), squadB(), createRng("resource-determinism"), { resourceMode: "points" });
    expect(second.winner).toBe(first.winner);
    expect(second.actions).toBe(first.actions);
    expect(second.resourceLeft).toEqual(first.resourceLeft);
  });
});
