/**
 * CLI экспериментальной боевой системы v3.
 *
 *   node tools/battle-sim-v3/cli.mjs validate
 *   node tools/battle-sim-v3/cli.mjs simulate --battles 10000 --seed 20270201
 *   node tools/battle-sim-v3/cli.mjs speed --battles 2000 --seed 20270202
 *   node tools/battle-sim-v3/cli.mjs characters --battles 8000 --seed 20270203
 *   node tools/battle-sim-v3/cli.mjs roles --battles 10000 --seed 20270204
 *   node tools/battle-sim-v3/cli.mjs triples --battles 40 --seed 20270205
 *   node tools/battle-sim-v3/cli.mjs policies --battles 3000 --seed 20270206
 *   node tools/battle-sim-v3/cli.mjs all
 *
 * Команда all пересобирает отчёты в tools/battle-sim-v3/results/.
 */
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  CHARACTERS,
  RULES,
  abilityProfile,
  cardOf,
  describeAbility,
  validateConfig,
} from "./config.ts";
import {
  turnModelExperiment,
  abilityAnalysis,
  teamRuleExperiment,
  skillExperiment,
  depthExperiment,
  targetExperiment,
  resourceExperiment,
  resourceBalance,
  resourceSpeed,
  resourceScenarios,
  resourceDependency,
} from "./experiments.mjs";
import {
  CHARACTER_IDS,
  POLICIES,
  RARITIES,
  cardSpec,
  createRng,
  roleLabel,
  simulate,
  simulateBattle,
  team,
} from "./engine.ts";

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const command = args[0];
const value = (name, fallback) => {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? args[index + 1] : fallback;
};
const numeric = (name, fallback) => Number(value(name, fallback));

const pct = (part, total) => Math.round((part / total) * 10000) / 100;

function summary(result) {
  return {
    battles: result.battles,
    sideAWinRate: pct(result.wins[0], result.battles),
    sideBWinRate: pct(result.wins[1], result.battles),
    drawRate: pct(result.draws, result.battles),
    endedByWipe: pct(result.endedByWipe, result.battles),
    endedByCap: pct(result.endedByCap, result.battles),
    avgRounds: Math.round(result.avgRounds * 100) / 100,
    avgActions: Math.round(result.avgActions * 100) / 100,
    estimatedMinutes: Math.round(((result.avgActions * RULES.secondsPerAction) / 60) * 100) / 100,
    avgDeaths: Math.round(result.avgDeaths * 100) / 100,
    burstBattles: pct(result.burstBattles, result.battles),
    maxHit: result.maxHit,
    specialShare: pct(result.decisions.specials, result.decisions.specials + result.decisions.basics),
  };
}

function characterTable(result) {
  return Object.values(result.characters)
    .map((row) => ({
      id: row.characterId,
      name: row.name,
      role: roleLabel(row.role),
      appearances: row.appearances,
      teamWinRate: pct(row.wins, row.appearances),
      deathRate: pct(row.deaths, row.appearances),
      damagePerTurn: Math.round((row.damageDealt / Math.max(1, row.rounds)) * 10) / 10,
      healingPerAppearance: Math.round((row.healingDone / Math.max(1, row.appearances)) * 10) / 10,
      shieldPerAppearance: Math.round((row.shieldGiven / Math.max(1, row.appearances)) * 10) / 10,
      specialShare: pct(row.specialUses, row.specialUses + row.basicUses),
    }))
    .sort((a, b) => b.teamWinRate - a.teamWinRate);
}

function roleTable(result) {
  return Object.entries(result.roles).map(([role, row]) => ({
    role,
    name: roleLabel(role),
    appearances: row.appearances,
    teamWinRate: pct(row.wins, row.appearances),
    deathRate: pct(row.deaths, row.appearances),
    damagePerTurn: Math.round((row.damageDealt / Math.max(1, row.rounds)) * 10) / 10,
    healingPerAppearance: Math.round((row.healingDone / Math.max(1, row.appearances)) * 10) / 10,
    shieldPerAppearance: Math.round((row.shieldGiven / Math.max(1, row.appearances)) * 10) / 10,
  }));
}

function roleCompositionStandings(result) {
  const buckets = new Map();
  for (const [key, row] of Object.entries(result.compositions)) {
    const roles = key
      .split("+")
      .map((id) => CHARACTERS.find((character) => character.id === id)?.role)
      .filter(Boolean)
      .sort()
      .map((role) => roleLabel(role))
      .join(" + ");
    const bucket = buckets.get(roles) ?? { roles, appearances: 0, wins: 0, distinctCompositions: 0 };
    bucket.appearances += row.appearances;
    bucket.wins += row.wins;
    bucket.distinctCompositions += 1;
    buckets.set(roles, bucket);
  }
  return [...buckets.values()]
    .map((bucket) => ({ ...bucket, winRate: pct(bucket.wins, bucket.appearances) }))
    .sort((a, b) => b.winRate - a.winRate);
}

function speedExperiment(battles, seed) {
  const steps = [];
  for (const multiplier of [0.8, 0.85, 0.9, 0.95, 1, 1.05, 1.1, 1.15, 1.2]) {
    const rng = createRng(`${seed}:speed:${multiplier}`);
    let winsA = 0;
    let draws = 0;
    let caps = 0;
    let actions = 0;
    for (let index = 0; index < battles; index++) {
      const base = randomTeamFor(rng, "legendary");
      const meanSpeed = base.reduce((sum, spec) => sum + speedOf(spec.characterId), 0) / base.length;
      const teamA = base.map((spec) => ({ ...spec }));
      const teamB = base.map((spec) => ({ ...spec }));
      const outcome = simulateBattle(teamA, teamB, rng, {
        policies: ["balanced", "balanced"],
        speedBias: [multiplier, 1],
      });
      void meanSpeed;
      if (outcome.winner === 0) winsA += 1;
      if (outcome.winner === "draw") draws += 1;
      if (outcome.endedBy === "cap") caps += 1;
      actions += outcome.actions;
    }
    steps.push({
      speedBiasA: multiplier,
      sideAWinRate: pct(winsA, battles),
      drawRate: pct(draws, battles),
      endedByCap: pct(caps, battles),
      avgActions: Math.round((actions / battles) * 100) / 100,
    });
  }
  return steps;
}

function randomTeamFor(rng, rarity) {
  const pool = CHARACTER_IDS.slice();
  for (let index = pool.length - 1; index > 0; index--) {
    const swap = Math.floor(rng() * (index + 1));
    [pool[index], pool[swap]] = [pool[swap], pool[index]];
  }
  const picked = [];
  for (const id of pool) {
    const role = CHARACTERS.find((character) => character.id === id).role;
    if (picked.filter((other) => CHARACTERS.find((character) => character.id === other).role === role).length >= RULES.maxPerRole) continue;
    picked.push(id);
    if (picked.length === RULES.teamSize) break;
  }
  return picked.map((id) => cardSpec(id, rarity));
}

function speedOf(characterId) {
  return CHARACTERS.find((character) => character.id === characterId).speed;
}

function triplesExperiment(battles, seed) {
  const rng = createRng(`${seed}:triples`);
  const rows = [];
  for (let first = 0; first < CHARACTER_IDS.length; first++) {
    for (let second = first + 1; second < CHARACTER_IDS.length; second++) {
      for (let third = second + 1; third < CHARACTER_IDS.length; third++) {
        const ids = [CHARACTER_IDS[first], CHARACTER_IDS[second], CHARACTER_IDS[third]];
        const roles = ids.map((id) => CHARACTERS.find((character) => character.id === id).role);
        if (roles.filter((role) => role === roles[0]).length === 3) continue;
        let wins = 0;
        let caps = 0;
        let actions = 0;
        for (let index = 0; index < battles; index++) {
          const opponent = randomTeamFor(rng, "legendary");
          const outcome = simulateBattle(team(ids), opponent, rng, { policies: ["balanced", "balanced"] });
          if (outcome.winner === 0) wins += 1;
          if (outcome.endedBy === "cap") caps += 1;
          actions += outcome.actions;
        }
        rows.push({
          ids,
          appearances: battles,
          winRate: pct(wins, battles),
          capRate: pct(caps, battles),
          avgActions: Math.round((actions / battles) * 100) / 100,
        });
      }
    }
  }
  rows.sort((a, b) => b.winRate - a.winRate);
  const rates = rows.map((row) => row.winRate);
  const mean = rates.reduce((sum, rate) => sum + rate, 0) / rates.length;
  const variance = rates.reduce((sum, rate) => sum + (rate - mean) ** 2, 0) / rates.length;
  return {
    battlesPerTriple: battles,
    triples: rows.length,
    meanWinRate: Math.round(mean * 100) / 100,
    stdev: Math.round(Math.sqrt(variance) * 100) / 100,
    above60: rows.filter((row) => row.winRate >= 60).length,
    below40: rows.filter((row) => row.winRate <= 40).length,
    strongest: rows.slice(0, 10),
    weakest: rows.slice(-5).reverse(),
  };
}

function policyExperiment(battles, seed) {
  const names = Object.keys(POLICIES);
  const matrix = [];
  for (const policyA of names) {
    for (const policyB of names) {
      const rng = createRng(`${seed}:${policyA}:${policyB}`);
      let winsA = 0;
      for (let index = 0; index < battles; index++) {
        const teamA = randomTeamFor(rng, "legendary");
        const teamB = randomTeamFor(rng, "legendary");
        const outcome = simulateBattle(teamA, teamB, rng, { policies: [policyA, policyB] });
        if (outcome.winner === 0) winsA += 1;
      }
      matrix.push({ policyA, policyB, winRateA: pct(winsA, battles) });
    }
  }
  const standings = names.map((policy) => {
    const rows = matrix.filter((row) => row.policyA === policy);
    return {
      policy,
      averageWinRate: Math.round((rows.reduce((sum, row) => sum + row.winRateA, 0) / rows.length) * 100) / 100,
      worstMatchup: Math.min(...rows.map((row) => row.winRateA)),
    };
  });
  return { battlesPerPair: battles, matrix, standings };
}

const buildRandom = (battles, seed) => simulate({ mode: "random", battles, seed });
const buildMirror = (battles, seed) => simulate({ mode: "mirror", battles, seed });

function reportRandom(result) {
  return {
    summary: summary(result),
    characters: characterTable(result),
    roles: roleTable(result),
    rarities: Object.entries(result.rarities).map(([rarity, row]) => ({
      rarity,
      appearances: row.appearances,
      teamWinRate: pct(row.wins, row.appearances),
      specialUsesPerBattle: Math.round((row.specialUses / row.appearances) * 100) / 100,
    })),
    cards: Object.values(result.cards)
      .map((row) => ({
        cardId: row.cardId,
        characterId: row.characterId,
        rarity: row.rarity,
        appearances: row.appearances,
        teamWinRate: pct(row.wins, row.appearances),
        damagePerAppearance: Math.round((row.damageDealt / row.appearances) * 10) / 10,
        healingPerAppearance: Math.round((row.healingDone / row.appearances) * 10) / 10,
      }))
      .sort((a, b) => b.teamWinRate - a.teamWinRate),
    compositionStandings: roleCompositionStandings(result),
  };
}


function decisionsReport(battles, seed) {
  const result = buildRandom(battles, seed);
  const d = result.decisions;
  const turns = d.specials + d.basics;
  return {
    experiment: "decisions",
    battles,
    turns,
    turnsPerBattle: Math.round((turns / battles) * 100) / 100,
    specialShare: pct(d.specials, turns),
    specialOffers: d.specialOffers,
    offersPerTurn: pct(d.specialOffers, turns),
    closeShare: pct(d.closeCalls, Math.max(1, d.specialOffers)),
    note: "closeShare — доля ходов, где способность была доступна и по полезности отличалась от базовой атаки не более чем на 10 %.",
  };
}

function abilitiesMarkdown() {
  const rare = ["common", "uncommon", "rare", "epic", "legendary"];
  const label = { common: "Обычная", uncommon: "Необычная", rare: "Редкая", epic: "Эпическая", legendary: "Легендарная" };
  const lines = [];
  for (const character of CHARACTERS) {
    for (const rarity of rare) {
      const card = cardOf(character.id, rarity);
      lines.push(`| ${character.name} | ${label[rarity]} | ${card.name} | ${describeAbility(card.ability.steps)} |`);
    }
  }
  return ["| Персонаж | Редкость | Карта | Способность |", "| --- | --- | --- | --- |", ...lines].join("\n");
}

if (command === "validate") {
  const problems = validateConfig();
  const profile = abilityProfile();
  process.stdout.write(
    `${JSON.stringify(
      {
        characters: CHARACTERS.length,
        cards: 80,
        problems,
        abilities: profile,
        rules: RULES,
        sample: CHARACTERS.slice(0, 3).map((character) => ({
          name: character.name,
          card: cardOf(character.id, "legendary").name,
          text: describeAbility(cardOf(character.id, "legendary").ability.steps),
        })),
        rarities: RARITIES,
      },
      null,
      2,
    )}\n`,
  );
} else if (command === "simulate") {
  const result = buildRandom(numeric("battles", 10000), value("seed", "20270201"));
  process.stdout.write(`${JSON.stringify(reportRandom(result), null, 2)}\n`);
} else if (command === "speed") {
  process.stdout.write(
    `${JSON.stringify({ experiment: "speed", battlesPerStep: numeric("battles", 2000), steps: speedExperiment(numeric("battles", 2000), value("seed", "20270202")) }, null, 2)}\n`,
  );
} else if (command === "characters") {
  const result = simulate({ mode: "random", battles: numeric("battles", 8000), seed: value("seed", "20270203"), rarity: "legendary" });
  process.stdout.write(`${JSON.stringify({ experiment: "characters-legendary", summary: summary(result), characters: characterTable(result), roles: roleTable(result) }, null, 2)}\n`);
} else if (command === "roles") {
  const battles = numeric("battles", 10000);
  const result = simulate({ mode: "random", battles, seed: value("seed", "20270204") });
  process.stdout.write(`${JSON.stringify({ experiment: "roles", battles, roleCompositionStandings: roleCompositionStandings(result) }, null, 2)}\n`);
} else if (command === "triples") {
  process.stdout.write(`${JSON.stringify({ experiment: "triples", ...triplesExperiment(numeric("battles", 40), value("seed", "20270205")) }, null, 2)}\n`);
} else if (command === "policies") {
  process.stdout.write(`${JSON.stringify({ experiment: "policies", ...policyExperiment(numeric("battles", 3000), value("seed", "20270206")) }, null, 2)}\n`);
} else if (command === "turn-model") {
  process.stdout.write(`${JSON.stringify(turnModelExperiment({
    battles: numeric("battles", 2000),
    speedBattles: numeric("speed-battles", 1200),
    seed: value("seed", "turn-model"),
  }), null, 2)}\n`);
} else if (command === "ability-analysis") {
  process.stdout.write(`${JSON.stringify(abilityAnalysis({
    battlesPerRarity: numeric("battles", 1200),
    seed: value("seed", "abilities"),
  }), null, 2)}\n`);
} else if (command === "team-rules") {
  process.stdout.write(`${JSON.stringify(teamRuleExperiment({
    battles: numeric("battles", 2000),
    seed: value("seed", "team-rules"),
  }), null, 2)}\n`);
} else if (command === "skill") {
  process.stdout.write(`${JSON.stringify(skillExperiment({
    battles: numeric("battles", 150),
    seed: value("seed", "skill"),
  }), null, 2)}\n`);
} else if (command === "play") {
  const { startPlay } = await import("./play.mjs");
  const split = (raw) => (raw ? raw.split(",").map((id) => id.trim()).filter(Boolean) : undefined);
  await startPlay({
    seed: value("seed", `play-${Date.now()}`),
    ai: value("ai", "balanced"),
    team: split(value("team", undefined)),
    enemy: split(value("enemy", undefined)),
  });
} else if (command === "resource") {
  process.stdout.write(`${JSON.stringify(resourceExperiment({
    battles: numeric("battles", 600),
    seed: value("seed", "resource"),
  }), null, 2)}\n`);
} else if (command === "resource-balance") {
  process.stdout.write(`${JSON.stringify(resourceBalance({
    battles: numeric("battles", 1200),
    seed: value("seed", "resource-balance"),
  }), null, 2)}\n`);
} else if (command === "resource-dependency") {
  process.stdout.write(`${JSON.stringify(resourceDependency({
    battles: numeric("battles", 1500),
    seed: value("seed", "resource-dependency"),
  }), null, 2)}\n`);
} else if (command === "resource-scenarios") {
  process.stdout.write(`${JSON.stringify(resourceScenarios({
    battles: numeric("battles", 400),
    seed: value("seed", "resource-scenarios"),
  }), null, 2)}\n`);
} else if (command === "resource-speed") {
  process.stdout.write(`${JSON.stringify(resourceSpeed({
    battles: numeric("battles", 1200),
    seed: value("seed", "resource-speed"),
  }), null, 2)}\n`);
} else if (command === "targets") {
  process.stdout.write(`${JSON.stringify(targetExperiment({
    battles: numeric("battles", 300),
    seed: value("seed", "targets"),
  }), null, 2)}\n`);
} else if (command === "depth") {
  process.stdout.write(`${JSON.stringify(depthExperiment({
    battles: numeric("battles", 150),
    analysisBattles: numeric("analysis-battles", 80),
    seed: value("seed", "depth"),
  }), null, 2)}\n`);
} else if (command === "decisions") {
  process.stdout.write(`${JSON.stringify(decisionsReport(numeric("battles", 6000), value("seed", "20270207")), null, 2)}\n`);
} else if (command === "abilities") {
  process.stdout.write(`${abilitiesMarkdown()}\n`);
} else if (command === "all") {
  const outDir = resolve(here, "results");
  mkdirSync(outDir, { recursive: true });
  const random = buildRandom(10000, "20270201");
  const mirror = buildMirror(10000, "20270202");
  const legendary = simulate({ mode: "random", battles: 8000, seed: "20270203", rarity: "legendary" });
  const charactersReport = {
    experiment: "characters-legendary",
    summary: summary(legendary),
    characters: characterTable(legendary),
    roles: roleTable(legendary),
  };
  const reports = {
    "random-10k.json": { experiment: "random-teams", ...reportRandom(random) },
    "mirror-10k.json": { experiment: "mirror-teams", summary: summary(mirror) },
    "characters.json": charactersReport,
    "speed.json": { experiment: "speed", battlesPerStep: 2000, steps: speedExperiment(2000, "20270202") },
    "roles.json": { experiment: "roles", battles: 10000, roleCompositionStandings: roleCompositionStandings(random) },
    "triples.json": { experiment: "triples", ...triplesExperiment(120, "20270205") },
    "policies.json": { experiment: "policies", ...policyExperiment(3000, "20270206") },
    "decisions.json": decisionsReport(6000, "20270207"),
  };
  for (const [file, payload] of Object.entries(reports)) {
    writeFileSync(resolve(outDir, file), `${JSON.stringify(payload, null, 2)}\n`);
  }
  writeFileSync(resolve(outDir, "abilities.md"), `${abilitiesMarkdown()}\n`);
  process.stdout.write(
    `${JSON.stringify(
      {
        random: reports["random-10k.json"].summary,
        mirror: reports["mirror-10k.json"].summary,
        triples: {
          mean: reports["triples.json"].meanWinRate,
          stdev: reports["triples.json"].stdev,
          above60: reports["triples.json"].above60,
          strongest: reports["triples.json"].strongest.slice(0, 3).map((row) => `${row.ids.join("+")}:${row.winRate}`),
        },
        policies: reports["policies.json"].standings,
        decisions: reports["decisions.json"],
      },
      null,
      2,
    )}\n`,
  );
} else {
  process.stderr.write("Unknown command. Use validate, simulate, speed, characters, roles, triples, policies, decisions, abilities, turn-model, ability-analysis, team-rules, skill, depth, targets, resource, resource-balance, resource-speed, resource-scenarios, resource-dependency, play or all.\n");
  process.exitCode = 1;
}
