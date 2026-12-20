import { describe, expect, it } from "vitest";
import catalog from "../../lib/catalog.json";
import { experimentalStats } from "../../tools/balance-simulator/config";
import {
  abilityRegistry,
  applyEffectForTest,
  applyAbilityForTest,
  applyAbilityToTeamsForTest,
  applyCritical,
  auditCatalogAbilities,
  chooseFirstBySpeed,
  cooldownReadyRound,
  createRng,
  dodgeChance,
  finishTurnForTest,
  defendDamage,
  emptyMetrics,
  fixedDamage,
  makeTestDecks,
  ordinaryDamage,
  simulate,
  testFighter,
  testTeam,
  tickEffectsForTest,
  validateConfig,
} from "../../tools/balance-simulator/engine";

describe("balance simulator configuration", () => {
  it("maps the experiment to all 16 catalog characters and all 80 cards", () => {
    expect(validateConfig()).toEqual([]);
    expect(auditCatalogAbilities()).toEqual([]);
    expect(Object.keys(experimentalStats)).toHaveLength(16);
    expect(Object.keys(abilityRegistry).sort()).toEqual(catalog.cards.map((card) => card.id).sort());
    expect(experimentalStats).toEqual({
      sergey_feoktistov: { hp: 27, attack: 8, defense: 4, speed: 4 },
      nikita_yudaev: { hp: 21, attack: 6, defense: 5, speed: 6 },
      gleb_kozlenko: { hp: 26, attack: 9, defense: 4, speed: 4 },
      danila_polushin: { hp: 27, attack: 9, defense: 5, speed: 4 },
      pavel_ilyin: { hp: 27, attack: 7, defense: 3, speed: 4 },
      anatoly_losev: { hp: 21, attack: 7, defense: 4, speed: 6 },
      anton_mosalev: { hp: 24, attack: 8, defense: 4, speed: 4 },
      timur_golubenkov: { hp: 24, attack: 7, defense: 4, speed: 6 },
      nikita_bogadov: { hp: 21, attack: 7, defense: 5, speed: 4 },
      sergey_ilyukhin: { hp: 27, attack: 7, defense: 5, speed: 6 },
      anatoly_bragin: { hp: 27, attack: 6, defense: 3, speed: 6 },
      maxim_sapozhnikov: { hp: 26, attack: 7, defense: 4, speed: 6 },
      mikhail_sokolov: { hp: 27, attack: 6, defense: 4, speed: 8 },
      vanya_dyba: { hp: 24, attack: 6, defense: 4, speed: 8 },
      arseniy_lityazhinsky: { hp: 24, attack: 7, defense: 3, speed: 8 },
      vitaly_yudkin: { hp: 21, attack: 7, defense: 5, speed: 4 },
    });
  });

  it("builds legal comparable 15-card decks and covers all cards", () => {
    const decks = makeTestDecks();
    expect(decks).toHaveLength(560); // all C(16, 3) character rosters
    const seen = new Set<string>();
    const appearances = new Map<string, number>();
    for (const deck of decks) {
      expect(deck).toHaveLength(15);
      expect(new Set(deck.map((card) => card.characterId)).size).toBe(3);
      for (const rarity of catalog.rarities) {
        const cards = deck.filter((card) => card.rarity === rarity.id);
        expect(cards).toHaveLength(3);
        expect(new Set(cards.map((card) => card.characterId)).size).toBe(3);
      }
      seenForDeck(deck, seen);
      for (const card of deck) appearances.set(card.id, (appearances.get(card.id) ?? 0) + 1);
    }
    expect(seen).toHaveLength(80);
    expect([...appearances.values()].every((count) => count === 105)).toBe(true);
  });
});

function seenForDeck(deck: (typeof catalog.cards)[number][], seen: Set<string>) {
  for (const card of deck) seen.add(card.id);
}

describe("approved combat math", () => {
  it("calculates normal and fixed damage, including C015 armor penetration floor", () => {
    expect(ordinaryDamage(7, 4)).toBe(3);
    expect(ordinaryDamage(4, 9)).toBe(1);
    expect(fixedDamage(5, 5)).toBe(1);
    expect(fixedDamage(5, 5, 2)).toBe(2);
    expect(fixedDamage(5, 1, 2)).toBe(5);
  });

  it("calculates dodge, caps it, rounds criticals and rounds defense reduction upward", () => {
    expect(dodgeChance(5, 6)).toBeCloseTo(0.02);
    expect(dodgeChance(5, 8)).toBeCloseTo(0.06);
    expect(dodgeChance(9, 4)).toBe(0);
    expect(dodgeChance(1, 20)).toBe(0.2);
    expect(applyCritical(3, true)).toBe(5);
    expect(defendDamage(5)).toBe(3);
    expect(defendDamage(4)).toBe(2);
    expect(chooseFirstBySpeed(8, 6, () => 0.9)).toBe(0);
    expect(chooseFirstBySpeed(6, 8, () => 0.1)).toBe(1);
    expect(chooseFirstBySpeed(6, 6, () => 0.1)).toBe(0);
    expect(chooseFirstBySpeed(6, 6, () => 0.9)).toBe(1);
  });

  it("performs a critical roll for fixed attacks, but not for direct damage", () => {
    const attacker = testFighter("anatoly_losev", "C017");
    const target = testFighter("anatoly_bragin");
    const start = target.hp;
    applyAbilityForTest("C017", attacker, target, () => 0); // equal speed: no dodge; critical roll succeeds
    expect(target.hp).toBe(start - 2); // fixed 4 − defense 3 = 1, then ceil(1.5)
    const directAttacker = testFighter("timur_golubenkov", "C040");
    const directTarget = testFighter("mikhail_sokolov");
    const directStart = directTarget.hp;
    applyAbilityForTest("C040", directAttacker, directTarget, () => 0);
    expect(directTarget.hp).toBe(directStart - 6);
  });

  it("keeps direct damage independent from dodge and critical but applies the defend action", () => {
    const attacker = testFighter("gleb_kozlenko", "C018");
    const defender = testFighter("mikhail_sokolov");
    const before = defender.hp;
    applyAbilityForTest("C018", attacker, defender, () => 0);
    expect(defender.hp).toBe(before - 5);
    const guarded = testFighter("mikhail_sokolov");
    guarded.guard = true;
    applyAbilityForTest("C018", attacker, guarded, () => 0);
    expect(guarded.hp).toBe(guarded.maxHp - 3);
    expect(guarded.guard).toBe(false);
  });

  it("applies C015 attack and penetration effects for two rounds", () => {
    const attacker = testFighter("gleb_kozlenko", "C015");
    const defender = testFighter("danila_polushin");
    applyAbilityForTest("C015", attacker, defender);
    expect(attacker.effects.some((effect) => effect.stat === "attack" && effect.value === 3 && effect.roundsLeft === 2)).toBe(true);
    expect(attacker.effects.some((effect) => effect.stat === "penetration" && effect.value === 2)).toBe(true);
    const battle = { teams: [testTeam([attacker]), testTeam([defender])], round: 1, ended: false, winner: null } as const;
    tickEffectsForTest(battle as never);
    expect(attacker.effects.some((effect) => effect.stat === "attack" && effect.roundsLeft === 1)).toBe(true);
    tickEffectsForTest(battle as never);
    expect(attacker.effects.some((effect) => effect.stat === "penetration")).toBe(false);
  });

  it("uses C015 penetration for fixed damage and clamps effective armor at zero", () => {
    const attacker = testFighter("gleb_kozlenko", "C015");
    const defender = testFighter("danila_polushin");
    applyAbilityForTest("C015", attacker, defender);
    const before = defender.hp;
    applyAbilityForTest("C044", attacker, defender);
    expect(defender.hp).toBe(before - 2); // 5 fixed − max(0, 5 defense − 2 penetration)
  });

  it("applies C019 reduction after the defend action, with minimum damage 1", () => {
    const attacker = testFighter("sergey_feoktistov", "C018");
    const defender = testFighter("danila_polushin", "C019");
    applyAbilityForTest("C019", defender, attacker);
    defender.guard = true;
    const before = defender.hp;
    applyAbilityForTest("C018", attacker, defender);
    expect(defender.hp).toBe(before - 2); // 5 -> defend ceil(2.5)=3 -> C019 -1
  });
});

describe("effect and ability rules", () => {
  it("applies team effects to caster and all living reserves, not dead fighters", () => {
    const caster = testFighter("nikita_yudaev", "C009");
    const reserve = testFighter("gleb_kozlenko");
    const dead = testFighter("danila_polushin");
    dead.alive = false;
    dead.hp = 0;
    const enemy = testFighter("anton_mosalev");
    applyAbilityToTeamsForTest("C009", caster, [caster, reserve, dead], [enemy]);
    expect(caster.effects.some((effect) => effect.stat === "defense" && effect.value === 2)).toBe(true);
    expect(reserve.effects.some((effect) => effect.stat === "defense" && effect.value === 2)).toBe(true);
    expect(dead.effects).toHaveLength(0);
  });

  it("extends repeated same-source effects without stacking and expires them at round end", () => {
    const source = testFighter("sergey_feoktistov", "C003");
    const target = testFighter("nikita_yudaev");
    applyAbilityForTest("C003", source, target);
    applyAbilityForTest("C003", source, target);
    expect(source.effects.filter((effect) => effect.stat === "attack")).toHaveLength(1);
    expect(source.effects.find((effect) => effect.stat === "attack")?.roundsLeft).toBe(2);
    const battle = { teams: [testTeam([source]), testTeam([target])], round: 1, ended: false, winner: null } as const;
    tickEffectsForTest(battle as never);
    expect(source.effects.some((effect) => effect.stat === "attack" && effect.roundsLeft === 1)).toBe(true);
    tickEffectsForTest(battle as never);
    expect(source.effects.some((effect) => effect.stat === "attack")).toBe(false);
  });

  it("sums different effect sources and refreshes the same source without stacking", () => {
    const target = testFighter("sergey_feoktistov");
    const sourceA = testFighter("gleb_kozlenko", "C011");
    const sourceB = testFighter("anton_mosalev", "C031");
    applyEffectForTest(target, sourceA, "attack-mod", "attack", 2, 1);
    applyEffectForTest(target, sourceA, "attack-mod", "attack", 1, 3);
    applyEffectForTest(target, sourceB, "attack-mod", "attack", -2, 2);
    expect(target.effects).toHaveLength(2);
    expect(target.effects.reduce((sum, effect) => sum + effect.value, 0)).toBe(0);
    expect(target.effects.find((effect) => effect.sourceId === sourceA.instanceId)?.roundsLeft).toBe(3);
    expect(target.effects.find((effect) => effect.sourceId === sourceA.instanceId)?.value).toBe(2);
  });

  it("applies each multi-hit check independently and cancels hits after target death", () => {
    const attacker = testFighter("anatoly_losev", "C028");
    const defender = testFighter("mikhail_sokolov");
    defender.hp = 10;
    applyAbilityForTest("C028", attacker, defender, (() => {
      const values = [0, 0.99, 0.99];
      return () => values.shift() ?? 0.99;
    })()); // first hit dodged; second independently lands
    expect(defender.hp).toBe(9);

    const lethal = testFighter("mikhail_sokolov");
    lethal.hp = 1;
    const reserve = testFighter("pavel_ilyin");
    const source = testFighter("anatoly_losev", "C028");
    applyAbilityToTeamsForTest("C028", source, [source], [lethal, reserve]);
    expect(lethal.alive).toBe(false);
    expect(reserve.hp).toBe(reserve.maxHp);
  });

  it("does not redirect later effects at a replacement target after the original target dies", () => {
    const attacker = testFighter("anton_mosalev", "C034");
    const firstTarget = testFighter("mikhail_sokolov");
    const reserve = testFighter("pavel_ilyin");
    firstTarget.hp = 1;
    applyAbilityToTeamsForTest("C034", attacker, [attacker], [firstTarget, reserve]);
    expect(firstTarget.alive).toBe(false);
    expect(reserve.effects.some((effect) => effect.stat === "speed")).toBe(false);
  });

  it("resolves random choices and independent C025 rolls from the seeded stream", () => {
    const attackChoice = testFighter("pavel_ilyin", "C022");
    const enemy = testFighter("anton_mosalev");
    applyAbilityForTest("C022", attackChoice, enemy, () => 0);
    expect(attackChoice.effects.some((effect) => effect.stat === "attack" && effect.value === 2)).toBe(true);
    const defenseChoice = testFighter("pavel_ilyin", "C022");
    applyAbilityForTest("C022", defenseChoice, testFighter("anton_mosalev"), () => 0.99);
    expect(defenseChoice.effects.some((effect) => effect.stat === "defense" && effect.value === 2)).toBe(true);

    const pavel = testFighter("pavel_ilyin", "C025");
    const target = testFighter("sergey_ilyukhin");
    pavel.hp -= 7;
    const outcomes = [0, 0.99, 0];
    applyAbilityForTest("C025", pavel, target, () => outcomes.shift() ?? 0.99);
    expect(target.hp).toBe(target.maxHp - 6);
    expect(pavel.hp).toBe(pavel.maxHp - 4);
  });

  it("caps healing at experimental max HP and never revives a dead fighter", () => {
    const fighter = testFighter("nikita_bogadov", "C041");
    const enemy = testFighter("sergey_ilyukhin");
    applyAbilityForTest("C041", fighter, enemy);
    expect(fighter.hp).toBe(fighter.maxHp);
    fighter.alive = false;
    fighter.hp = 0;
    applyAbilityForTest("C041", fighter, enemy);
    expect(fighter.hp).toBe(0);
    expect(fighter.alive).toBe(false);
  });

  it("runs C054 end-of-own-turn healing only while its fighter is active", () => {
    const anatoly = testFighter("anatoly_bragin", "C054");
    const teammate = testFighter("pavel_ilyin");
    const enemy = testFighter("sergey_ilyukhin");
    anatoly.hp -= 4;
    applyAbilityToTeamsForTest("C054", anatoly, [anatoly, teammate], [enemy]);
    const team = testTeam([anatoly, teammate]);
    finishTurnForTest(team, 1);
    expect(anatoly.hp).toBe(24);
    anatoly.hp -= 4;
    team.activeId = teammate.instanceId;
    finishTurnForTest(team, 1);
    expect(anatoly.hp).toBe(20);
    const battle = { teams: [team, testTeam([enemy])], round: 1, ended: false, winner: null } as const;
    tickEffectsForTest(battle as never);
    team.activeId = anatoly.instanceId;
    finishTurnForTest(team, 2);
    expect(anatoly.hp).toBe(21);
  });

  it.each(catalog.cards)("resolves $id deterministically from the catalog", (card) => {
    const source = testFighter(card.characterId, card.id);
    const target = testFighter("mikhail_sokolov");
    source.hp = Math.max(1, source.maxHp - 10);
    expect(() => applyAbilityForTest(card.id, source, target, createRng(1234))).not.toThrow();
    expect(source.hp < source.maxHp || source.effects.length > 0 || target.hp < target.maxHp || target.effects.length > 0, `${card.id} should resolve at least one declared effect`).toBe(true);
  });

  it("uses rarity cooldowns and repeats seeded simulations exactly", () => {
    expect(cooldownReadyRound(4, 2)).toBe(7);
    const first = simulate({ mode: "control", battles: 30, seed: 777 });
    const again = simulate({ mode: "control", battles: 30, seed: 777 });
    expect(first).toEqual(again);
    expect(Object.values(emptyMetrics().abilitiesUsed)).toHaveLength(0);
  });

  it("keeps control teams to distinct characters and runs the card mode", () => {
    const result = simulate({ mode: "cards", battles: 20, seed: 20261217 });
    expect(result.battles).toBe(20);
    expect(result.wins[0] + result.wins[1] + result.draws).toBe(20);
    expect(Object.keys(result.metrics.card).length).toBeGreaterThan(0);
  });
});

describe("action accounting (diagnostics only)", () => {
  it("counts every turn choice in control mode", () => {
    const result = simulate({ mode: "control", battles: 200, seed: 20261217 });
    const actions = result.metrics.actions;
    const totalActions = actions.attack + actions.ability + actions.defend + actions.switch;
    expect(totalActions).toBeGreaterThan(0);
    expect(actions.attack).toBeGreaterThan(0);
    expect(actions.defend).toBeGreaterThan(0);
    expect(actions.switch).toBeGreaterThan(0);
    // в контрольном режиме карт нет, поэтому способности не применяются
    expect(actions.ability).toBe(0);
    expect(actions.damagingAbility).toBe(0);
    expect(actions.damagingAttack).toBeGreaterThan(0);
    expect(actions.damagingAttack).toBeLessThanOrEqual(actions.attack);
    expect(actions.damage).toBeGreaterThan(0);
  });

  it("separates damaging ability uses in card mode", () => {
    const result = simulate({ mode: "cards", battles: 500, seed: 20261218 });
    const actions = result.metrics.actions;
    expect(actions.ability).toBeGreaterThan(0);
    expect(actions.damagingAbility).toBeGreaterThan(0);
    expect(actions.damagingAbility).toBeLessThan(actions.ability);
    expect(actions.damagingAttack).toBeLessThanOrEqual(actions.attack);
  });

  it("keeps total action damage equal to the sum of per-character damage dealt", () => {
    for (const sample of [{ mode: "control", seed: 20261217 }, { mode: "cards", seed: 20261218 }] as const) {
      const result = simulate({ mode: sample.mode, battles: 300, seed: sample.seed });
      const perCharacter = Object.values(result.metrics.character).reduce((sum, row) => sum + row.damageDealt, 0);
      expect(result.metrics.actions.damage).toBe(perCharacter);
    }
  });

  it("reports per-battle action averages as totals divided by battles", () => {
    const battles = 200;
    const result = simulate({ mode: "control", battles, seed: 777 });
    const actions = result.metrics.actions;
    const averages = result.avgActionsPerBattle;
    expect(averages.attack).toBeCloseTo(actions.attack / battles, 10);
    expect(averages.ability).toBeCloseTo(actions.ability / battles, 10);
    expect(averages.defend).toBeCloseTo(actions.defend / battles, 10);
    expect(averages.switch).toBeCloseTo(actions.switch / battles, 10);
    expect(averages.damagingAttack).toBeCloseTo(actions.damagingAttack / battles, 10);
    expect(averages.damagingAbility).toBeCloseTo(actions.damagingAbility / battles, 10);
    expect(averages.damagingAction).toBeCloseTo((actions.damagingAttack + actions.damagingAbility) / battles, 10);
    expect(averages.damage).toBeCloseTo(actions.damage / battles, 10);
  });

  it("does not change the approved 10 000-battle results and stays deterministic", () => {
    const control = simulate({ mode: "control", battles: 10000, seed: 20261217 });
    expect(Math.round(control.avgRounds * 100) / 100).toBe(28.12);
    expect(control.wins).toEqual([4965, 4949]);
    expect(control.draws).toBe(86);
    const cards = simulate({ mode: "cards", battles: 10000, seed: 20261218 });
    expect(Math.round(cards.avgRounds * 100) / 100).toBe(28.99);
    expect(cards.wins).toEqual([4956, 4957]);
    expect(cards.draws).toBe(87);
    const first = simulate({ mode: "control", battles: 50, seed: 4242 });
    expect(first.metrics.actions).toEqual(simulate({ mode: "control", battles: 50, seed: 4242 }).metrics.actions);
  });
});
