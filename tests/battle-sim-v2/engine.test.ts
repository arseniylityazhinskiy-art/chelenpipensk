import { describe, expect, it } from "vitest";
import catalog from "../../lib/catalog.json";
import { ABILITY_SPECS, CARDS, CHARACTERS, RULES, ROLES, abilityCoverage, validateConfig } from "../../tools/battle-sim-v2/config";
import { attackTargets, createRng, makeFighter, simulate, simulateBattle } from "../../tools/battle-sim-v2/engine";

const card = (characterId: string, rarity: string) => {
  const found = CARDS.find((entry) => entry.characterId === characterId && entry.rarity === rarity);
  if (!found) throw new Error(`no ${rarity} card for ${characterId}`);
  return { characterId, cardId: found.id };
};

describe("battle system v2 configuration", () => {
  it("covers all 16 characters and all 80 catalog cards", () => {
    expect(validateConfig()).toEqual([]);
    expect(abilityCoverage()).toEqual({ characters: 16, cards: 80, abilities: 80 });
    expect(Object.keys(ABILITY_SPECS).sort()).toEqual(catalog.cards.map((entry) => entry.id).sort());
    for (const character of CHARACTERS) {
      expect(CARDS.filter((entry) => entry.characterId === character.id)).toHaveLength(5);
    }
  });

  it("assigns every character a role with a passive", () => {
    const roles = new Set(CHARACTERS.map((character) => character.role));
    expect([...roles].sort()).toEqual(["attacker", "support", "tank"]);
    for (const role of roles) expect(ROLES[role].passive.length).toBeGreaterThan(0);
  });

  it("builds a fighter from the card ability and the character stats", () => {
    const fighter = makeFighter(card("danila_polushin", "epic"), 0, "0-0");
    expect(fighter.role).toBe("tank");
    expect(fighter.special.name).toBe(CARDS.find((entry) => entry.id === fighter.cardId)!.name);
    expect(fighter.cooldown).toBeGreaterThanOrEqual(0);
    expect(fighter.stats.turns).toBe(0);
  });
});

describe("battle system v2 mechanics", () => {
  it("creates reproducible simulations for the same seed", () => {
    const first = simulate({ mode: "random", battles: 120, seed: 424242 });
    const again = simulate({ mode: "random", battles: 120, seed: 424242 });
    expect(again.wins).toEqual(first.wins);
    expect(again.avgActions).toBe(first.avgActions);
    expect(again.characters).toEqual(first.characters);
  });

  it("finishes every battle within the action cap and decides the winner", () => {
    const outcome = simulateBattle(
      [card("anton_mosalev", "rare"), card("timur_golubenkov", "rare"), card("gleb_kozlenko", "rare")],
      [card("danila_polushin", "rare"), card("mikhail_sokolov", "rare"), card("vitaly_yudkin", "rare")],
      createRng("cap-test"),
    );
    expect(outcome.actions).toBeLessThanOrEqual(RULES.maxActions);
    expect(["wipe", "cap"]).toContain(outcome.endedBy);
    expect(["draw", 0, 1]).toContain(outcome.winner);
    expect(outcome.fighters).toHaveLength(6);
  });

  it("keeps the first strike fair in mirror battles", () => {
    const result = simulate({ mode: "mirror", battles: 2000, seed: "fairness" });
    const share = result.wins[0] / (result.wins[0] + result.wins[1]);
    expect(share).toBeGreaterThan(0.45);
    expect(share).toBeLessThan(0.55);
  });

  it("redirects basic attacks to a taunting card but lets abilities choose any target", () => {
    const battle = { rng: () => 0.5, teams: [[], []] } as unknown as Parameters<typeof attackTargets>[0];
    const attacker = makeFighter(card("anton_mosalev", "rare"), 0, "0-0");
    const tank = makeFighter(card("danila_polushin", "epic"), 1, "1-0");
    const squishy = makeFighter(card("gleb_kozlenko", "rare"), 1, "1-1");
    tank.effects.push({ id: "taunt", turns: 2 });
    (battle as unknown as { teams: [ReturnType<typeof makeFighter>[], ReturnType<typeof makeFighter>[]] }).teams = [[attacker], [tank, squishy]];
    expect(attackTargets(battle, attacker).map((unit) => unit.uid)).toEqual(["1-0"]);
    expect(attackTargets(battle, attacker, true).map((unit) => unit.uid).sort()).toEqual(["1-0", "1-1"]);
  });

  it("counts a stun as a lost turn, not as damage", () => {
    const result = simulate({
      mode: "fixed",
      battles: 200,
      seed: "stun",
      teamA: [card("vitaly_yudkin", "legendary"), card("danila_polushin", "rare"), card("mikhail_sokolov", "rare")],
      teamB: [card("anton_mosalev", "rare"), card("timur_golubenkov", "rare"), card("gleb_kozlenko", "rare")],
    });
    const stunned = Object.values(result.characters).reduce((sum, row) => sum + row.stunnedTurns, 0);
    const yudkin = result.characters["vitaly_yudkin"];
    expect(yudkin).toBeTruthy();
    expect(yudkin.damageDealt).toBeGreaterThan(0);
    // Оглушение стоит оглушённому хода, поэтому счётчик потерянных ходов больше нуля.
    expect(stunned).toBeGreaterThan(0);
  });

  it("answers incoming single-target hits with retribution damage", () => {
    const result = simulate({
      mode: "fixed",
      battles: 100,
      seed: "retribution",
      teamA: [card("danila_polushin", "epic"), card("mikhail_sokolov", "rare"), card("anatoly_bragin", "rare")],
      teamB: [card("anton_mosalev", "rare"), card("timur_golubenkov", "rare"), card("gleb_kozlenko", "rare")],
    });
    const tankDamage = Object.values(result.characters)
      .filter((row) => row.role === "tank")
      .reduce((sum, row) => sum + row.damageDealt, 0);
    const tankTurns = Object.values(result.characters)
      .filter((row) => row.role === "tank")
      .reduce((sum, row) => sum + row.turns, 0);
    // Ответные удары дают урон сверх обычных ходов.
    expect(tankDamage / tankTurns).toBeGreaterThan(140);
  });

  it("does not stall: no long stretches without HP changes in mixed battles", () => {
    const result = simulate({ mode: "random", battles: 400, seed: "stall" });
    expect(result.stallBattles).toBe(0);
    expect(result.endedByWipe / result.battles).toBeGreaterThan(0.9);
    expect(result.avgActions).toBeGreaterThan(20);
    expect(result.avgActions).toBeLessThan(RULES.maxActions);
  });

  it("keeps average battle length inside the 3–5 minute target", () => {
    const result = simulate({ mode: "random", battles: 1000, seed: "length" });
    expect(result.avgSeconds).toBeGreaterThan(180);
    expect(result.avgSeconds).toBeLessThan(300);
  });
});
