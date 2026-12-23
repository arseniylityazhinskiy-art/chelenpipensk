#!/usr/bin/env node
/**
 * CLI экспериментальной боевой системы v2.
 *
 * Примеры:
 *   node tools/battle-sim-v2/cli.mjs validate
 *   node tools/battle-sim-v2/cli.mjs simulate --battles 10000 --seed 20270101
 *   node tools/battle-sim-v2/cli.mjs simulate --mode mirror --battles 10000 --seed 20270102 --speedA 1.15
 *   node tools/battle-sim-v2/cli.mjs speed --battles 4000 --seed 20270103
 *   node tools/battle-sim-v2/cli.mjs roles --battles 10000 --seed 20270104
 *   node tools/battle-sim-v2/cli.mjs stress --battles 2000 --seed 20270105
 *   node tools/battle-sim-v2/cli.mjs all
 */
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { CARDS, CHARACTER_BY_ID, RARITY_COOLDOWN, RULES, ROLES, abilityCoverage, validateConfig } from "./config.ts";
import { simulate } from "./engine.ts";

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const command = args[0] ?? "validate";

function value(name, fallback) {
  const index = args.indexOf(`--${name}`);
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
}
function numeric(name, fallback) {
  const raw = value(name, String(fallback));
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) throw new Error(`--${name} must be a number`);
  return parsed;
}
const round = (value) => Math.round(value * 100) / 100;
const percent = (part, total) => (total ? round((part / total) * 100) : 0);

function cardFor(characterId, rarity = "rare") {
  const card = CARDS.find((entry) => entry.characterId === characterId && entry.rarity === rarity);
  if (!card) throw new Error(`No ${rarity} card for ${characterId}`);
  return { characterId, cardId: card.id };
}
function team(characterIds, rarity) {
  return characterIds.map((id) => cardFor(id, rarity));
}

function battleSummary(result) {
  return {
    battles: result.battles,
    seed: result.seed,
    sideAWinRate: percent(result.wins[0], result.battles),
    sideBWinRate: percent(result.wins[1], result.battles),
    drawRate: percent(result.draws, result.battles),
    endedByWipe: percent(result.endedByWipe, result.battles),
    endedByCap: percent(result.endedByCap, result.battles),
    avgActions: round(result.avgActions),
    estimatedMinutes: round(result.avgSeconds / 60),
    avgDeaths: round(result.avgDeaths),
    burstBattles: percent(result.burstBattles, result.battles),
    stallBattles: percent(result.stallBattles, result.battles),
    avgMaxActionsWithoutHpChange: round(result.avgMaxNoProgress),
    maxHit: result.maxHit,
    avgFirstDeathAction: result.avgFirstDeathAction === null ? null : round(result.avgFirstDeathAction),
  };
}

function characterTable(result) {
  return Object.values(result.characters)
    .map((row) => ({
      id: row.characterId,
      name: row.name,
      role: ROLES[row.role].name,
      appearances: row.appearances,
      teamWinRate: percent(row.wins, row.appearances),
      deathRate: percent(row.deaths, row.appearances),
      turns: row.turns,
      damagePerTurn: round(row.damageDealt / Math.max(1, row.turns)),
      specialShare: percent(row.specialUses, row.specialUses + row.basicUses),
      healingPerBattle: round(row.healingDone / row.appearances),
      kills: row.kills,
    }))
    .sort((a, b) => b.teamWinRate - a.teamWinRate);
}

function cardTable(result) {
  return Object.values(result.cards)
    .filter((row) => row.appearances >= 30)
    .map((row) => ({
      cardId: row.cardId,
      character: CHARACTER_BY_ID[row.characterId].name,
      ability: row.abilityName,
      rarity: row.rarity,
      cooldown: RARITY_COOLDOWN[row.rarity],
      appearances: row.appearances,
      teamWinRate: percent(row.wins, row.appearances),
      usesPerBattle: round(row.specialUses / row.appearances),
      damagePerUse: round(row.specialDamage / Math.max(1, row.specialUses)),
      deathsPerBattle: round(row.deaths / row.appearances),
    }))
    .sort((a, b) => b.teamWinRate - a.teamWinRate);
}

function roleTable(result) {
  return Object.fromEntries(Object.entries(result.roles).map(([role, row]) => [role, {
    name: ROLES[role].name,
    passive: ROLES[role].passive,
    appearances: row.appearances,
    teamWinRate: percent(row.wins, row.appearances),
    damagePerTurn: round(row.damageDealt / Math.max(1, row.turns)),
    damageTakenPerTurn: round(row.damageTaken / Math.max(1, row.turns)),
    deathRate: percent(row.deaths, row.appearances),
    healingPerBattle: round(row.healingDone / row.appearances),
    specialShare: percent(row.specialUses, row.specialUses + row.basicUses),
  }]));
}

function rarityTable(result) {
  return Object.fromEntries(Object.entries(result.rarities).map(([rarity, row]) => [rarity, {
    cooldown: RARITY_COOLDOWN[rarity],
    appearances: row.appearances,
    teamWinRate: percent(row.wins, row.appearances),
    usesPerBattle: round(row.specialUses / row.appearances),
  }]));
}

function compositionTable(result, threshold = 60) {
  const rows = Object.entries(result.compositions)
    .filter(([, row]) => row.appearances >= threshold)
    .map(([key, row]) => ({
      composition: key.split("+").map((id) => CHARACTER_BY_ID[id].name).join(", "),
      roles: key.split("+").map((id) => ROLES[CHARACTER_BY_ID[id].role].name).join(" + "),
      appearances: row.appearances,
      winRate: percent(row.wins, row.appearances),
    }))
    .sort((a, b) => b.winRate - a.winRate);
  return {
    strongest: rows.slice(0, 10),
    weakest: rows.slice(-10).reverse(),
    compositionsAbove60: rows.filter((row) => row.winRate >= 60).length,
    compositionsBelow40: rows.filter((row) => row.winRate < 40).length,
    compared: rows.length,
  };
}

function fullReport(result) {
  return {
    mode: result.mode,
    rules: RULES,
    battle: battleSummary(result),
    roles: roleTable(result),
    rarities: rarityTable(result),
    characters: characterTable(result),
    cards: cardTable(result),
    compositions: compositionTable(result),
    recentOutcomes: result.recentOutcomes,
  };
}

/** Сравнение «одинаковые команды, разная скорость» — прямое влияние скорости. */
function speedExperiment(battles, seed) {
  const biases = [0.85, 0.9, 0.95, 1, 1.05, 1.1, 1.15];
  return biases.map((bias) => {
    const result = simulate({ mode: "mirror", battles, seed: `${seed}:speed:${bias}`, speedBiasA: bias });
    return {
      speedBiasA: bias,
      sideAWinRate: percent(result.wins[0], result.battles),
      sideBWinRate: percent(result.wins[1], result.battles),
      drawRate: percent(result.draws, result.battles),
      avgActions: round(result.avgActions),
      endedByCap: percent(result.endedByCap, result.battles),
    };
  });
}

/** Эффективность ролей: агрегация случайных составов по набору ролей (10 000 боёв в simulate). */
function roleExperiment(battles, seed) {
  const result = simulate({ mode: "random", battles, seed });
  const groups = {};
  for (const [key, row] of Object.entries(result.compositions)) {
    const roles = key.split("+").map((id) => CHARACTER_BY_ID[id].role).sort().join("+");
    const group = (groups[roles] ??= { appearances: 0, wins: 0, characters: new Set(), examples: 0 });
    group.appearances += row.appearances;
    group.wins += row.wins;
    group.examples += 1;
    for (const id of key.split("+")) group.characters.add(CHARACTER_BY_ID[id].name);
  }
  const standings = Object.entries(groups)
    .filter(([, row]) => row.appearances >= 100)
    .map(([roles, row]) => ({
      roles: roles.split("+").map((role) => ROLES[role].name).join(" + "),
      appearances: row.appearances,
      distinctCompositions: row.examples,
      winRate: percent(row.wins, row.appearances),
    }))
    .sort((a, b) => b.winRate - a.winRate);
  const byRole = Object.fromEntries(Object.entries(result.roles).map(([role, row]) => [role, {
    name: ROLES[role].name,
    passive: ROLES[role].passive,
    appearances: row.appearances,
    teamWinRate: percent(row.wins, row.appearances),
    damagePerTurn: round(row.damageDealt / Math.max(1, row.turns)),
    deathRate: percent(row.deaths, row.appearances),
    healingPerBattle: round(row.healingDone / row.appearances),
    specialShare: percent(row.specialUses, row.specialUses + row.basicUses),
  }]));
  return { battles, roleCompositionStandings: standings, participants: byRole };
}

/** Сценарии, в которых возможны защитные циклы: лечение против лечения и против танков. */
function stressExperiment(battles, seed) {
  const healers = ["nikita_bogadov", "sergey_ilyukhin", "maxim_sapozhnikov"].map((id) => cardFor(id, "legendary"));
  const healers2 = ["sergey_feoktistov", "pavel_ilyin", "nikita_yudaev"].map((id) => cardFor(id, "legendary"));
  const tanks = ["danila_polushin", "mikhail_sokolov", "vitaly_yudkin"].map((id) => cardFor(id, "legendary"));
  const attackers = ["anton_mosalev", "timur_golubenkov", "gleb_kozlenko"].map((id) => cardFor(id, "legendary"));
  const scenarios = [
    ["healers-vs-healers", healers, healers2],
    ["healers-vs-tanks", healers, tanks],
    ["tanks-vs-tanks", tanks, tanks],
    ["healers-vs-attackers", healers, attackers],
    ["tanks-vs-attackers", tanks, attackers],
  ];
  return scenarios.map(([name, teamA, teamB]) => {
    const result = simulate({ mode: "fixed", battles, seed: `${seed}:${name}`, teamA, teamB });
    return { scenario: name, ...battleSummary(result) };
  });
}

if (command === "validate") {
  const errors = validateConfig();
  if (errors.length > 0) {
    process.stderr.write(`${errors.map((error) => `- ${error}`).join("\n")}\n`);
    process.exitCode = 1;
  } else {
    process.stdout.write(`${JSON.stringify({ ok: true, ...abilityCoverage(), roles: Object.keys(ROLES), rules: RULES }, null, 2)}\n`);
  }
} else if (command === "simulate") {
  const mode = value("mode", "random");
  if (mode !== "random" && mode !== "mirror") throw new Error("--mode must be random or mirror");
  const battles = numeric("battles", 10000);
  const seed = value("seed", "20270101");
  const speedA = numeric("speedA", 1);
  const rarity = value("rarity", undefined);
  const result = simulate({ mode, battles, seed, speedBiasA: speedA, rarity });
  process.stdout.write(`${JSON.stringify(fullReport(result), null, 2)}\n`);
} else if (command === "speed") {
  process.stdout.write(`${JSON.stringify({ experiment: "speed", battlesPerStep: numeric("battles", 4000), steps: speedExperiment(numeric("battles", 4000), value("seed", "20270103")) }, null, 2)}\n`);
} else if (command === "roles") {
  process.stdout.write(`${JSON.stringify({ experiment: "roles", ...roleExperiment(numeric("battles", 10000), value("seed", "20270104")) }, null, 2)}\n`);
} else if (command === "stress") {
  process.stdout.write(`${JSON.stringify({ experiment: "stress", scenarios: stressExperiment(numeric("battles", 2000), value("seed", "20270105")) }, null, 2)}\n`);
} else if (command === "all") {
  const outDir = resolve(here, "results");
  mkdirSync(outDir, { recursive: true });
  const random = simulate({ mode: "random", battles: 10000, seed: "20270101" });
  const mirror = simulate({ mode: "mirror", battles: 10000, seed: "20270102" });
  const reports = {
    "random-10k.json": { experiment: "random-teams", ...fullReport(random) },
    "mirror-10k.json": { experiment: "mirror-teams", ...fullReport(mirror) },
    "speed.json": { experiment: "speed", battlesPerStep: 4000, steps: speedExperiment(4000, "20270103") },
    "roles.json": { experiment: "roles", ...roleExperiment(10000, "20270104") },
    "stress.json": { experiment: "stress", scenarios: stressExperiment(2000, "20270105") },
  };
  for (const [file, payload] of Object.entries(reports)) {
    writeFileSync(resolve(outDir, file), `${JSON.stringify(payload, null, 2)}\n`);
  }
  process.stdout.write(`${JSON.stringify({
    written: Object.keys(reports),
    battle: battleSummary(random),
    mirror: battleSummary(mirror),
    roles: reports["roles.json"].roleCompositionStandings,
    speed: reports["speed.json"].steps,
    stress: reports["stress.json"].scenarios,
  }, null, 2)}\n`);
} else {
  process.stderr.write(`Unknown command ${command}. Use validate, simulate, speed, roles, stress or all.\n`);
  process.exitCode = 1;
}
