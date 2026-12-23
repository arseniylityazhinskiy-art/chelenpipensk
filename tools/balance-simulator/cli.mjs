import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import catalog from "../../lib/catalog.json" with { type: "json" };
import { SIMULATOR_CATALOG_SHA256 } from "./config.js";
import { makeTestDecks, simulate, validateConfig } from "./engine.ts";

const args = process.argv.slice(2);
const command = args[0] ?? "validate";
const value = (name, fallback) => {
  const index = args.indexOf(`--${name}`);
  return index < 0 ? fallback : args[index + 1];
};
const numeric = (name, fallback) => {
  const parsed = Number(value(name, fallback));
  if (!Number.isFinite(parsed)) throw new Error(`--${name} must be a number`);
  return parsed;
};

function catalogHash() {
  return createHash("sha256").update(readFileSync(resolve("lib/catalog.json"))).digest("hex");
}
function validate() {
  const errors = validateConfig();
  const hash = catalogHash();
  if (hash !== SIMULATOR_CATALOG_SHA256) errors.push("Catalog SHA-256 does not match the approved 1.5 checksum");
  const decks = makeTestDecks();
  if (decks.some((deck) => deck.length !== 15)) errors.push("A generated test deck does not contain 15 cards");
  if (errors.length) {
    process.stderr.write(`${errors.map((error) => `- ${error}`).join("\n")}\n`);
    process.exitCode = 1;
    return;
  }
  process.stdout.write(JSON.stringify({ ok: true, catalogVersion: catalog.version, cards: catalog.cards.length, characters: catalog.characters.length, sha256: hash, legalTestDecks: decks.length }, null, 2) + "\n");
}
function actionReport(result) {
  const totals = result.metrics.actions;
  const allActions = totals.attack + totals.ability + totals.defend + totals.switch;
  const damagingActions = totals.damagingAttack + totals.damagingAbility;
  const allRounds = result.avgRounds * result.battles;
  return {
    totals: {
      attack: totals.attack,
      ability: totals.ability,
      defend: totals.defend,
      switch: totals.switch,
      damagingAttack: totals.damagingAttack,
      damagingAbility: totals.damagingAbility,
      damagingAction: damagingActions,
      damage: totals.damage,
    },
    perBattle: {
      attack: round(result.avgActionsPerBattle.attack),
      ability: round(result.avgActionsPerBattle.ability),
      defend: round(result.avgActionsPerBattle.defend),
      switch: round(result.avgActionsPerBattle.switch),
      damagingAttack: round(result.avgActionsPerBattle.damagingAttack),
      damagingAbility: round(result.avgActionsPerBattle.damagingAbility),
      damagingAction: round(result.avgActionsPerBattle.damagingAction),
      damage: round(result.avgActionsPerBattle.damage),
    },
    sharesPercent: {
      attack: percent(totals.attack, allActions),
      ability: percent(totals.ability, allActions),
      defend: percent(totals.defend, allActions),
      switch: percent(totals.switch, allActions),
      damaging: percent(damagingActions, allActions),
      attackHit: percent(totals.damagingAttack, totals.attack),
      abilityDamage: percent(totals.damagingAbility, totals.ability),
    },
    rates: {
      actionsPerRound: round(allActions / Math.max(1, allRounds)),
      damagePerRound: round(totals.damage / Math.max(1, allRounds)),
      damagePerAction: round(totals.damage / Math.max(1, allActions)),
    },
  };
}
function summarize(result) {
  const characterRows = Object.entries(result.metrics.character).map(([id, row]) => ({
    character: catalog.characters.find((character) => character.id === id)?.name ?? id,
    appearances: row.appearances,
    teamWinRate: percent(row.wins, row.appearances),
    survivorRate: percent(row.survivors, row.appearances),
    avgDamageDealt: round(row.damageDealt / row.appearances),
    avgDamageReceived: round(row.damageReceived / row.appearances),
  })).sort((a, b) => b.teamWinRate - a.teamWinRate);
  const cardRows = Object.entries(result.metrics.card).map(([id, row]) => {
    const card = catalog.cards.find((entry) => entry.id === id);
    return {
      id,
      character: card?.characterName,
      rarity: card?.rarityName,
      appearances: row.appearances,
      teamWinRate: percent(row.wins, row.appearances),
      uses: row.abilityUses,
      battlesUsed: row.battlesUsed,
      battleUseRate: percent(row.battlesUsed, row.appearances),
      avgUsesWhenUsed: round(row.abilityUses / Math.max(1, row.battlesUsed)),
      avgDamageDealt: round(row.damageDealt / row.appearances),
      avgDamageReceived: round(row.damageReceived / row.appearances),
      avgHealing: round(row.healing / row.appearances),
      avgAbilityDamage: round(row.effectiveAbilityValue / Math.max(1, row.abilityUses)),
    };
  }).sort((a, b) => b.teamWinRate - a.teamWinRate);
  const rarityRows = catalog.rarities.map((rarity) => {
    const cards = catalog.cards.filter((card) => card.rarity === rarity.id);
    const totals = cards.reduce((sum, card) => {
      const metric = result.metrics.card[card.id];
      if (!metric) return sum;
      sum.appearances += metric.appearances;
      sum.wins += metric.wins;
      sum.uses += metric.abilityUses;
      sum.battlesUsed += metric.battlesUsed;
      return sum;
    }, { appearances: 0, wins: 0, uses: 0, battlesUsed: 0 });
    return { rarity: rarity.name, appearances: totals.appearances, teamWinRate: percent(totals.wins, totals.appearances), battleAbilityUseRate: percent(totals.battlesUsed, totals.appearances), abilityUses: totals.uses };
  });
  const combinations = Object.entries(result.metrics.combinations).filter(([, row]) => row.appearances >= 3).map(([combination, row]) => ({ combination, ...row, winRate: percent(row.wins, row.appearances) })).sort((a, b) => b.winRate - a.winRate);
  return {
    mode: result.mode,
    seed: result.seed,
    battles: result.battles,
    wins: { sideA: result.wins[0], sideB: result.wins[1], draws: result.draws },
    averageRounds: round(result.avgRounds),
    actions: actionReport(result),
    characters: characterRows,
    cards: cardRows,
    rarities: rarityRows,
    strongestObservedCombinations: combinations.slice(0, 10),
    weakestObservedCombinations: combinations.slice(-10).reverse(),
    abilitiesUsed: result.metrics.abilitiesUsed,
  };
}
function percent(value, total) { return total ? round((value / total) * 100) : 0; }
function round(value) { return Math.round(value * 100) / 100; }

if (command === "validate") validate();
else if (command === "simulate") {
  const mode = value("mode", "control");
  if (mode !== "control" && mode !== "cards") throw new Error("--mode must be control or cards");
  const battles = numeric("battles", 10000);
  const seed = value("seed", "20261217");
  const seedValue = /^-?\d+$/.test(seed) ? Number(seed) : seed;
  process.stdout.write(JSON.stringify(summarize(simulate({ mode, battles, seed: seedValue })), null, 2) + "\n");
} else if (command === "sensitivity") {
  const battles = numeric("battles", 10000);
  const seed = value("seed", "20261219");
  const seedValue = /^-?\d+$/.test(seed) ? Number(seed) : seed;
  const strategySpecs = [["ability-forward", 0.8], ["baseline", 1], ["cautious", 1.25]];
  const results = [];
  const comparisons = [];
  for (const mode of ["control", "cards"]) {
    const runs = strategySpecs.map(([label, temperament]) => {
      const runSeed = `${seedValue}:${mode}:${label}`;
      const result = simulate({ mode, battles, seed: runSeed, temperament });
      results.push({ mode, strategy: label, temperament, seed: runSeed, battles, sideAWinRate: percent(result.wins[0], battles), sideBWinRate: percent(result.wins[1], battles), drawRate: percent(result.draws, battles), avgRounds: round(result.avgRounds) });
      return { label, result };
    });
    const baseline = runs.find((run) => run.label === "baseline").result;
    const characterRows = Object.entries(baseline.metrics.character).map(([id, row]) => {
      const rates = runs.map(({ result }) => {
        const metric = result.metrics.character[id];
        return metric ? metric.wins / metric.appearances : 0;
      });
      return { id, name: catalog.characters.find((entry) => entry.id === id)?.name ?? id, baselineWinRate: percent(rates[1], 1), minWinRate: percent(Math.min(...rates), 1), maxWinRate: percent(Math.max(...rates), 1), rangePp: round((Math.max(...rates) - Math.min(...rates)) * 100) };
    }).sort((a, b) => b.rangePp - a.rangePp);
    const cardRows = mode === "cards" ? Object.entries(baseline.metrics.card).map(([id, row]) => {
      const rates = runs.map(({ result }) => {
        const metric = result.metrics.card[id];
        return metric ? metric.wins / metric.appearances : 0;
      });
      const uses = runs.map(({ result }) => {
        const metric = result.metrics.card[id];
        return metric ? metric.battlesUsed / metric.appearances : 0;
      });
      return { id, baselineWinRate: percent(rates[1], 1), minWinRate: percent(Math.min(...rates), 1), maxWinRate: percent(Math.max(...rates), 1), winRateRangePp: round((Math.max(...rates) - Math.min(...rates)) * 100), minBattleUseRate: percent(Math.min(...uses), 1), maxBattleUseRate: percent(Math.max(...uses), 1) };
    }).sort((a, b) => b.winRateRangePp - a.winRateRangePp) : [];
    comparisons.push({ mode, characterWinRateSensitivity: characterRows, cardWinRateSensitivity: cardRows });
  }
  process.stdout.write(JSON.stringify({ strategyOutcomes: results, sensitivity: comparisons }, null, 2) + "\n");
} else {
  process.stderr.write("Usage: node tools/balance-simulator/cli.mjs <validate|simulate|sensitivity> [options]\n");
  process.exitCode = 2;
}
