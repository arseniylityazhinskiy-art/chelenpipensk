/**
 * Эксперименты тактического обзора v3.
 *
 * Считаются отдельно от основного CLI: это разовые проверки глубины,
 * а не постоянные отчёты баланса. Ничего не меняют в правилах по умолчанию —
 * варианты правил включаются флагами на время прогона.
 */
import { CARD_BY_ID, CARDS, CHARACTERS, EFFECTS, RULES, cardOf, describeAbility } from "./config.ts";
import {
  RARITIES,
  cardSpec,
  createRng,
  randomTeam,
  setDecisionRecorder,
  setPlannerRecorder,
  simulateBattle,
  simulateBattleMeter,
  team,
} from "./engine.ts";

const pct = (part, total) => Math.round((part / Math.max(1, total)) * 10000) / 100;
const round = (value, digits = 2) => Math.round(value * 10 ** digits) / 10 ** digits;

/* ------------------------------------------------------------------ */
/* Генерация команд по варианту правил                                  */
/* ------------------------------------------------------------------ */

/** Случайная команда с учётом лимита роли и (необязательно) копий персонажа. */
function sampleTeam(rng, { maxPerRole = RULES.maxPerRole, allowDuplicates = false, rarity = "legendary" } = {}) {
  const pool = CHARACTERS.map((character) => character.id);
  const chosen = [];
  const roles = {};
  let guard = 0;
  while (chosen.length < RULES.teamSize && guard++ < 200) {
    const id = pool[Math.floor(rng() * pool.length)];
    const character = CHARACTERS.find((candidate) => candidate.id === id);
    const copies = chosen.filter((existing) => existing === id).length;
    if (!allowDuplicates && copies > 0) continue;
    if (allowDuplicates && copies >= 2) continue;
    const used = roles[character.role] ?? 0;
    if (used >= maxPerRole) continue;
    roles[character.role] = used + 1;
    chosen.push(id);
  }
  return chosen.map((id) =>
    cardSpec(id, rarity === "mixed" ? RARITIES[Math.floor(rng() * RARITIES.length)] : rarity),
  );
}

function roleKey(specs) {
  return specs
    .map((spec) => CHARACTERS.find((character) => character.id === spec.characterId).role)
    .sort()
    .join("+");
}

/* ------------------------------------------------------------------ */
/* 1. Модель порядка ходов: слоты против индивидуальной шкалы           */
/* ------------------------------------------------------------------ */

function summarizeModel(runBattle, rng, battles) {
  let wins = [0, 0];
  let draws = 0;
  let caps = 0;
  let actions = 0;
  let roundsTotal = 0;
  let turns = [0, 0];
  for (let index = 0; index < battles; index++) {
    const left = sampleTeam(rng);
    const right = sampleTeam(rng);
    const outcome = runBattle(left, right, rng);
    if (outcome.winner === 0) wins[0] += 1;
    else if (outcome.winner === 1) wins[1] += 1;
    else draws += 1;
    if (outcome.endedBy === "cap") caps += 1;
    actions += outcome.actions;
    roundsTotal += outcome.rounds;
    for (const fighter of outcome.fighters) turns[fighter.side] += fighter.stats.turns;
  }
  return {
    battles,
    sideAWinRate: pct(wins[0], battles),
    sideBWinRate: pct(wins[1], battles),
    drawRate: pct(draws, battles),
    capRate: pct(caps, battles),
    avgActions: round(actions / battles),
    avgRounds: round(roundsTotal / battles),
    actionsPerSide: [round(turns[0] / battles, 1), round(turns[1] / battles, 1)],
  };
}

function speedCurve(runBattle, seed, battlesPerStep) {
  const biases = [0.8, 0.9, 1, 1.1, 1.2];
  return biases.map((bias) => {
    const rng = createRng(`${seed}-${bias}`);
    let wins = 0;
    let actions = 0;
    const turns = [0, 0];
    for (let index = 0; index < battlesPerStep; index++) {
      const left = sampleTeam(rng);
      const right = sampleTeam(rng);
      const outcome = runBattle(left, right, rng, { speedBias: [bias, 1] });
      if (outcome.winner === 0) wins += 1;
      actions += outcome.actions;
      for (const fighter of outcome.fighters) turns[fighter.side] += fighter.stats.turns;
    }
    return {
      speedBiasA: bias,
      sideAWinRate: pct(wins, battlesPerStep),
      avgActions: round(actions / battlesPerStep),
      turnsRatio: round(turns[0] / Math.max(1, turns[1]), 3),
    };
  });
}

export function turnModelExperiment({ battles = 3000, speedBattles = 1500, seed = "turn-model" } = {}) {
  const slots = (left, right, rng, options = {}) => simulateBattle(left, right, rng, options);
  const meter = (left, right, rng, options = {}) => simulateBattleMeter(left, right, rng, options);
  return {
    experiment: "turn-model",
    battles,
    speedBattles,
    models: {
      slots: {
        summary: summarizeModel(slots, createRng(`${seed}-slots`), battles),
        speed: speedCurve(slots, `${seed}-slots-speed`, speedBattles),
      },
      meter: {
        summary: summarizeModel(meter, createRng(`${seed}-meter`), battles),
        speed: speedCurve(meter, `${seed}-meter-speed`, speedBattles),
      },
    },
  };
}

/* ------------------------------------------------------------------ */
/* 2. Анализ способностей всех 80 карт                                   */
/* ------------------------------------------------------------------ */

function staticProfile(card) {
  const steps = card.ability.steps;
  const flat = [];
  const walk = (list) => {
    for (const step of list) {
      if (step.t === "chance") walk(step.options.flat());
      else flat.push(step);
    }
  };
  walk(steps);
  const damage = flat.filter((step) => step.t === "damage");
  const utility = flat.filter((step) => step.t !== "damage");
  const kinds = new Set(utility.map((step) => (step.t === "effect" ? step.effect : step.t)));
  return {
    hasDamage: damage.length > 0,
    hasUtility: utility.length > 0,
    shape: damage.length > 0 && utility.length > 0 ? "damage+rider" : damage.length > 0 ? "damage-only" : "utility-only",
    utilityKinds: [...kinds],
    hits: damage.reduce((sum, step) => sum + step.hits, 0),
    area: damage.some((step) => step.target === "allEnemies"),
  };
}

export function abilityAnalysis({ battlesPerRarity = 1500, seed = "abilities" } = {}) {
  const perCard = new Map();
  const ensure = (cardId) => {
    if (!perCard.has(cardId)) {
      perCard.set(cardId, {
        offers: 0,
        chosen: 0,
        zeroUtility: 0,
        closeCalls: 0,
        gapSum: 0,
        gapPositive: 0,
        specialUtilitySum: 0,
        specialUtilitySq: 0,
        categoryWins: { damage: 0, heal: 0, shield: 0, buff: 0, debuff: 0, cleanse: 0, dispel: 0 },
        chosenNonDamage: 0,
        riderDead: 0,
        targetSamples: 0,
        targetClose: 0,
        targetAutomatic: 0,
        rounds: [],
      });
    }
    return perCard.get(cardId);
  };

  setDecisionRecorder((sample) => {
    const row = ensure(sample.cardId);
    row.offers += 1;
    if (sample.chosenSpecial) row.chosen += 1;
    const scale = Math.max(1, Math.abs(sample.basicUtility), Math.abs(sample.specialUtility));
    const gap = (sample.specialUtility - sample.basicUtility) / scale;
    row.gapSum += gap;
    if (gap > 0) row.gapPositive += 1;
    if (Math.abs(gap) <= 0.1) row.closeCalls += 1;
    if (sample.specialUtility <= 0) row.zeroUtility += 1;
    const positiveUtility = Math.max(0, sample.specialUtility);
    row.specialUtilitySum += positiveUtility;
    row.specialUtilitySq += positiveUtility * positiveUtility;
    row.rounds.push(sample.round);
    const categories = sample.categories ?? {};
    let bestCategory = null;
    let bestValue = 0;
    for (const [category, value] of Object.entries(categories)) {
      if (value > bestValue) {
        bestValue = value;
        bestCategory = category;
      }
    }
    if (bestCategory) {
      row.categoryWins[bestCategory] = (row.categoryWins[bestCategory] ?? 0) + 1;
      if (sample.chosenSpecial && bestCategory !== "damage") row.chosenNonDamage += 1;
    }
    const rider = Object.entries(categories)
      .filter(([category]) => category !== "damage")
      .reduce((sum, [, value]) => sum + value, 0);
    if (rider <= 1) row.riderDead += 1;
    const options = (sample.targetOptions ?? []).slice().sort((a, b) => b.utility - a.utility);
    if (options.length >= 2) {
      row.targetSamples += 1;
      const top = options[0].utility;
      const second = options[1].utility;
      if (top > 0 && Math.abs(top - second) / Math.max(1, Math.abs(top)) <= 0.1) row.targetClose += 1;
      if (top > 0 && second / Math.max(1, top) <= 0.5) row.targetAutomatic += 1;
    }
  });

  const battleLog = [];
  for (const rarity of RARITIES) {
    const rng = createRng(`${seed}-${rarity}`);
    let battles = 0;
    while (battles < battlesPerRarity) {
      const left = sampleTeam(rng, { rarity });
      const right = sampleTeam(rng, { rarity });
      const outcome = simulateBattle(left, right, rng);
      battleLog.push(outcome);
      battles += 1;
    }
  }
  setDecisionRecorder(null);

  const rows = CARDS.map((card) => {
    const data = perCard.get(card.id);
    const profile = staticProfile(card);
    const character = CHARACTERS.find((candidate) => candidate.id === card.characterId);
    if (!data) {
      return {
        cardId: card.id,
        character: character.name,
        rarity: card.rarity,
        texts: card.ability.text,
        shape: profile.shape,
        utilityKinds: profile.utilityKinds,
        offers: 0,
        chosenRate: 0,
        note: "карта не встретилась в выборке",
      };
    }
    return {
      cardId: card.id,
      character: character.name,
      role: character.role,
      rarity: card.rarity,
      ability: card.ability.text,
      shape: profile.shape,
      utilityKinds: profile.utilityKinds,
      hits: profile.hits,
      area: profile.area,
      offers: data.offers,
      chosenRate: pct(data.chosen, data.offers),
      meanGap: round(data.gapSum / Math.max(1, data.offers), 3),
      betterShare: pct(data.gapPositive, data.offers),
      closeShare: pct(data.closeCalls, data.offers),
      zeroUtilityShare: pct(data.zeroUtility, data.offers),
      chosenNonDamageShare: pct(data.chosenNonDamage, Math.max(1, data.chosen)),
      riderDeadShare: pct(data.riderDead, data.offers),
      utilityCv: (() => {
        const n = Math.max(1, data.offers);
        const mean = data.specialUtilitySum / n;
        if (mean <= 1) return 0;
        const variance = Math.max(0, data.specialUtilitySq / n - mean * mean);
        return round(Math.sqrt(variance) / mean, 2);
      })(),
      targetCloseShare: pct(data.targetClose, data.targetSamples),
      targetAutomaticShare: pct(data.targetAutomatic, data.targetSamples),
      categoryWins: data.categoryWins,
      avgRound: round(data.rounds.reduce((sum, value) => sum + value, 0) / Math.max(1, data.rounds.length), 2),
    };
  });

  const withOffers = rows.filter((row) => row.offers > 0);
  const withRider = withOffers.filter((row) => row.shape === "damage+rider");
  const summary = {
    cards: rows.length,
    cardsWithOffers: withOffers.length,
    avgChosenRate: round(withOffers.reduce((sum, row) => sum + row.chosenRate, 0) / withOffers.length, 1),
    alwaysBetter: withOffers.filter((row) => row.chosenRate >= 85).length,
    rarelyUsed: withOffers.filter((row) => row.chosenRate <= 20).length,
    conditionalZero: withOffers.filter((row) => row.zeroUtilityShare >= 15).length,
    closeChoiceCards: withOffers.filter((row) => row.closeShare >= 20).length,
    damageRider: rows.filter((row) => row.shape === "damage+rider").length,
    damageOnly: rows.filter((row) => row.shape === "damage-only").length,
    utilityOnly: rows.filter((row) => row.shape === "utility-only").length,
    nonDamagePreferred: pct(
      withOffers.filter((row) => row.categoryWins.heal + row.categoryWins.shield + row.categoryWins.buff + row.categoryWins.debuff + row.categoryWins.dispel + row.categoryWins.cleanse >
        row.categoryWins.damage).length,
      withOffers.length,
    ),
    battleCapRate: pct(battleLog.filter((outcome) => outcome.endedBy === "cap").length, battleLog.length),
    avgRiderDeadShare: round(withRider.reduce((sum, row) => sum + row.riderDeadShare, 0) / Math.max(1, withRider.length), 1),
    cardsWithDeadRider: withRider.filter((row) => row.riderDeadShare >= 40).length,
    cardsWithRider: withRider.length,
    midRangeCards: withOffers.filter((row) => row.chosenRate > 20 && row.chosenRate < 85).length,
    midRangeList: withOffers
      .filter((row) => row.chosenRate > 20 && row.chosenRate < 85)
      .map((row) => ({ character: row.character, rarity: row.rarity, chosenRate: row.chosenRate })),
    avgUtilityCv: round(withOffers.reduce((sum, row) => sum + row.utilityCv, 0) / withOffers.length, 2),
    mostConditional: withOffers
      .slice()
      .sort((a, b) => b.utilityCv - a.utilityCv)
      .slice(0, 5)
      .map((row) => ({ character: row.character, rarity: row.rarity, utilityCv: row.utilityCv, chosenRate: row.chosenRate })),
    leastConditional: withOffers
      .slice()
      .sort((a, b) => a.utilityCv - b.utilityCv)
      .slice(0, 5)
      .map((row) => ({ character: row.character, rarity: row.rarity, utilityCv: row.utilityCv, chosenRate: row.chosenRate })),
    avgTargetCloseShare: round(withOffers.reduce((sum, row) => sum + row.targetCloseShare, 0) / withOffers.length, 1),
    avgTargetAutomaticShare: round(withOffers.reduce((sum, row) => sum + row.targetAutomaticShare, 0) / withOffers.length, 1),
  };

  return { experiment: "ability-analysis", battles: battleLog.length, summary, rows };
}

/* ------------------------------------------------------------------ */
/* 3. Варианты ограничений команды                                      */
/* ------------------------------------------------------------------ */

const VARIANTS = [
  { id: "current", label: "не больше 2 карт одной роли (текущее правило)", maxPerRole: 2, allowDuplicates: false },
  { id: "no-role-cap", label: "без ограничения ролей", maxPerRole: 3, allowDuplicates: false },
  { id: "two-copies-role-cap", label: "до 2 копий персонажа, лимит ролей сохранён", maxPerRole: 2, allowDuplicates: true },
  { id: "two-copies", label: "до 2 копий персонажа, роли без ограничения", maxPerRole: 3, allowDuplicates: true },
];

export function teamRuleExperiment({ battles = 4000, seed = "team-rules" } = {}) {
  const results = [];
  const originalMaxPerRole = RULES.maxPerRole;
  const originalAllowDuplicates = RULES.allowDuplicates;
  for (const variant of VARIANTS) {
    RULES.maxPerRole = variant.maxPerRole;
    RULES.allowDuplicates = variant.allowDuplicates;
    const rng = createRng(`${seed}-${variant.id}`);
    const perCharacter = {};
    const perComposition = {};
    let caps = 0;
    let draws = 0;
    let nineThree = { appearances: 0, wins: 0 };
    for (const character of CHARACTERS) perCharacter[character.id] = { appearances: 0, wins: 0 };
    let played = 0;
    let attempts = 0;
    while (played < battles && attempts < battles * 4) {
      attempts += 1;
      const left = sampleTeam(rng, variant);
      const right = sampleTeam(rng, variant);
      const outcome = simulateBattle(left, right, rng);
      if (outcome.winner === "draw") {
        draws += 1;
        continue;
      }
      played += 1;
      if (outcome.endedBy === "cap") caps += 1;
      const winner = outcome.winner;
      const composition = roleKey(left);
      perComposition[composition] ??= { appearances: 0, wins: 0 };
      perComposition[composition].appearances += 1;
      const roles = composition.split("+");
      if (roles[0] === roles[1] && roles[1] === roles[2]) {
        nineThree.appearances += 1;
        if (winner === 0) nineThree.wins += 1;
      }
      perComposition[composition].wins += winner === 0 ? 1 : 0;
      for (const spec of left) {
        perCharacter[spec.characterId].appearances += 1;
        if (winner === 0) perCharacter[spec.characterId].wins += 1;
      }
    }
    const rates = Object.entries(perCharacter)
      .filter(([, row]) => row.appearances > 0)
      .map(([id, row]) => ({ id, name: CHARACTERS.find((character) => character.id === id).name, winRate: pct(row.wins, row.appearances) }))
      .sort((a, b) => b.winRate - a.winRate);
    results.push({
      id: variant.id,
      label: variant.label,
      battles: played,
      drawRate: pct(draws, draws + played),
      capRate: pct(caps, played),
      characterSpread: { min: rates[rates.length - 1]?.winRate, max: rates[0]?.winRate, stdev: round(stdev(rates.map((row) => row.winRate))) },
      strongest: rates.slice(0, 3),
      weakest: rates.slice(-3),
      tripleSameRole: { ...nineThree, winRate: pct(nineThree.wins, nineThree.appearances) },
      compositions: Object.entries(perComposition)
        .map(([composition, row]) => ({ composition, appearances: row.appearances, winRate: pct(row.wins, row.appearances) }))
        .sort((a, b) => b.winRate - a.winRate),
    });
  }
  RULES.maxPerRole = originalMaxPerRole;
  RULES.allowDuplicates = originalAllowDuplicates;
  return { experiment: "team-rules", battles, variants: results };
}

function stdev(values) {
  if (values.length <= 1) return 0;
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  return Math.sqrt(values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (values.length - 1));
}

/* ------------------------------------------------------------------ */
/* 4. Влияние качества решений: игрок против ИИ                         */
/* ------------------------------------------------------------------ */

const POLICIES_FOR_SKILL = ["planner", "balanced", "aggressive", "support", "control", "random"];

export function skillExperiment({ battles = 200, seed = "skill" } = {}) {
  const matrix = [];
  for (const policyA of POLICIES_FOR_SKILL) {
    for (const policyB of POLICIES_FOR_SKILL) {
      const rng = createRng(`${seed}-${policyA}-${policyB}`);
      let wins = 0;
      let losses = 0;
      let draws = 0;
      for (let index = 0; index < battles; index++) {
        const squad = sampleTeam(rng);
        // Зеркальные составы: разница только в качестве решений.
        const outcome = simulateBattle(squad, squad, createRng(`${seed}-${policyA}-${policyB}-${index}`), {
          policies: [policyA, policyB],
        });
        if (outcome.winner === 0) wins += 1;
        else if (outcome.winner === 1) losses += 1;
        else draws += 1;
      }
      matrix.push({ policyA, policyB, winRateA: pct(wins, battles), drawRate: pct(draws, battles), battles });
    }
  }
  const standings = POLICIES_FOR_SKILL.map((policy) => {
    const rows = matrix.filter((row) => row.policyA === policy && row.policyB !== policy);
    return {
      policy,
      averageWinRate: round(rows.reduce((sum, row) => sum + row.winRateA, 0) / rows.length, 1),
      worst: Math.min(...rows.map((row) => row.winRateA)),
      best: Math.max(...rows.map((row) => row.winRateA)),
    };
  }).sort((a, b) => b.averageWinRate - a.averageWinRate);
  const headToHead = {};
  for (const row of matrix) headToHead[`${row.policyA}-vs-${row.policyB}`] = row.winRateA;
  return { experiment: "skill", battlesPerPair: battles, standings, matrix, headToHead };
}

/* ------------------------------------------------------------------ */
/* 4b. Глубина решений: насколько варианты вообще различаются           */
/* ------------------------------------------------------------------ */

export function depthExperiment({ battles = 200, analysisBattles = 120, seed = "depth" } = {}) {
  const pairs = [
    ["planner", "balanced"],
    ["planner", "planner"],
    ["balanced", "balanced"],
    ["balanced", "random"],
    ["planner", "random"],
    ["aggressive", "balanced"],
  ];
  const edges = pairs.map(([policyA, policyB]) => {
    const rng = createRng(`${seed}-${policyA}-${policyB}`);
    let wins = 0;
    let losses = 0;
    let draws = 0;
    let actions = 0;
    for (let index = 0; index < battles; index++) {
      const squad = sampleTeam(rng);
      const outcome = simulateBattle(squad, squad, createRng(`${seed}-${policyA}-${policyB}-${index}`), {
        policies: [policyA, policyB],
      });
      actions += outcome.actions;
      if (outcome.winner === 0) wins += 1;
      else if (outcome.winner === 1) losses += 1;
      else draws += 1;
    }
    return {
      matchup: `${policyA} vs ${policyB}`,
      policyA,
      policyB,
      battles,
      winRateA: pct(wins, battles),
      winRateB: pct(losses, battles),
      drawRate: pct(draws, battles),
      avgActions: round(actions / battles),
    };
  });

  const spread = { samples: 0, decisive: 0, meaningful: 0, indifferent: 0, total: 0, evaluated: 0, byCharacter: {} };
  setPlannerRecorder((sample) => {
    if (sample.candidates < 2) return;
    spread.samples += 1;
    // Один из вариантов сразу выигрывает/проигрывает бой — это не «разница оценки»,
    // а решающий ход, считаем отдельно.
    if (Math.abs(sample.bestScore) >= 900_000) {
      spread.decisive += 1;
      return;
    }
    const relative = (sample.bestScore - sample.secondScore) / Math.max(1, sample.teamHp);
    spread.evaluated += 1;
    spread.total += relative;
    if (relative >= 0.01) spread.meaningful += 1;
    if (relative <= 0.001) spread.indifferent += 1;
    spread.byCharacter[sample.characterId] ??= { samples: 0, meaningful: 0, total: 0 };
    spread.byCharacter[sample.characterId].samples += 1;
    spread.byCharacter[sample.characterId].total += relative;
    if (relative >= 0.01) spread.byCharacter[sample.characterId].meaningful += 1;
  });
  const rng = createRng(`${seed}-analysis`);
  for (let index = 0; index < analysisBattles; index++) {
    const squad = sampleTeam(rng);
    simulateBattle(squad, squad, createRng(`${seed}-analysis-${index}`), { policies: ["planner", "planner"] });
  }
  setPlannerRecorder(null);

  const byCharacter = Object.entries(spread.byCharacter)
    .map(([id, row]) => ({
      id,
      name: CHARACTERS.find((character) => character.id === id)?.name ?? id,
      samples: row.samples,
      meaningfulShare: pct(row.meaningful, row.samples),
      meanRelativeSpread: round((row.total / Math.max(1, row.samples)) * 100, 2),
    }))
    .sort((a, b) => b.meanRelativeSpread - a.meanRelativeSpread);

  return {
    experiment: "depth",
    edges,
    decisionSpread: {
      samples: spread.samples,
      decisiveShare: pct(spread.decisive, spread.samples),
      meaningfulShare: pct(spread.meaningful, Math.max(1, spread.evaluated)),
      indifferentShare: pct(spread.indifferent, Math.max(1, spread.evaluated)),
      meanRelativeSpreadPct: round((spread.total / Math.max(1, spread.evaluated)) * 100, 2),
      byCharacter,
    },
  };
}

/* ------------------------------------------------------------------ */
/* 4c. Насколько важен выбор цели                                        */
/* ------------------------------------------------------------------ */

const TARGET_RULES = ["policy", "weakestHp", "strongestAttack", "random"];

export function targetExperiment({ battles = 300, seed = "targets" } = {}) {
  const matrix = [];
  for (const ruleA of TARGET_RULES) {
    for (const ruleB of TARGET_RULES) {
      let wins = 0;
      for (let index = 0; index < battles; index++) {
        const rng = createRng(`${seed}-${ruleA}-${ruleB}-${index}-team`);
        const squad = sampleTeam(rng);
        // Зеркальные составы: отличается только правило выбора цели.
        const outcome = simulateBattle(squad, squad.map((spec) => ({ ...spec })), createRng(`${seed}-${ruleA}-${ruleB}-${index}`), {
          targetRules: [ruleA, ruleB],
        });
        if (outcome.winner === 0) wins += 1;
      }
      matrix.push({ ruleA, ruleB, winRateA: pct(wins, battles), battles });
    }
  }
  const standings = TARGET_RULES.map((rule) => {
    const rows = matrix.filter((row) => row.ruleA === rule && row.ruleB !== rule);
    return {
      rule,
      averageWinRate: round(rows.reduce((sum, row) => sum + row.winRateA, 0) / rows.length, 1),
      worst: Math.min(...rows.map((row) => row.winRateA)),
      best: Math.max(...rows.map((row) => row.winRateA)),
    };
  }).sort((a, b) => b.averageWinRate - a.averageWinRate);
  return { experiment: "targets", battlesPerPair: battles, standings, matrix };
}


/* ------------------------------------------------------------------ */
/* 6. Ресурсная система: три модели оплаты способностей                 */
/* ------------------------------------------------------------------ */

export const RESOURCE_MODES = ["cooldown", "energy", "points"];

/** Зеркальный бой: одинаковый состав и одинаковый seed для всех моделей. */
function mirrorBattle(mode, policyA, policyB, seed, index) {
  const teamRng = createRng(`${seed}-team-${index}`);
  const squad = sampleTeam(teamRng, { rarity: "mixed" });
  return simulateBattle(squad, squad.map((spec) => ({ ...spec })), createRng(`${seed}-fight-${index}`), {
    resourceMode: mode,
    policies: [policyA, policyB],
  });
}

function tally(outcome, acc) {
  if (outcome.winner === 0) acc.wins[0] += 1;
  else if (outcome.winner === 1) acc.wins[1] += 1;
  else acc.draws += 1;
  acc.actions += outcome.actions;
  acc.rounds += outcome.rounds;
  if (outcome.endedBy === "cap") acc.caps += 1;
  for (const fighter of outcome.fighters) {
    acc.turns[fighter.side] += fighter.stats.turns;
    acc.specials[fighter.side] += fighter.stats.specialUses;
  }
  if (outcome.firstDeathSide === 1) {
    acc.firstBloodA += 1;
    if (outcome.winner === 0) acc.firstBloodWinsA += 1;
  } else if (outcome.firstDeathSide === 0) {
    acc.firstBloodB += 1;
    if (outcome.winner === 1) acc.firstBloodWinsB += 1;
  }
  acc.resourceLeft[0] += outcome.resourceLeft[0];
  acc.resourceLeft[1] += outcome.resourceLeft[1];
  acc.wasted[0] += outcome.resourceWasted[0];
  acc.wasted[1] += outcome.resourceWasted[1];
}

function emptyTally() {
  return {
    wins: [0, 0],
    draws: 0,
    actions: 0,
    rounds: 0,
    caps: 0,
    turns: [0, 0],
    specials: [0, 0],
    firstBloodA: 0,
    firstBloodWinsA: 0,
    firstBloodB: 0,
    firstBloodWinsB: 0,
    resourceLeft: [0, 0],
    wasted: [0, 0],
  };
}

function finishTally(acc, battles) {
  return {
    battles,
    winRateA: pct(acc.wins[0], battles),
    winRateB: pct(acc.wins[1], battles),
    drawRate: pct(acc.draws, battles),
    capRate: pct(acc.caps, battles),
    avgActions: round(acc.actions / battles),
    avgRounds: round(acc.rounds / battles),
    minutes: round((acc.actions / battles) * 0.1, 2),
    specialShare: pct(acc.specials[0] + acc.specials[1], acc.turns[0] + acc.turns[1]),
    firstBloodWinRateA: acc.firstBloodA > 0 ? pct(acc.firstBloodWinsA, acc.firstBloodA) : 0,
    firstBloodWinRateB: acc.firstBloodB > 0 ? pct(acc.firstBloodWinsB, acc.firstBloodB) : 0,
    resourceLeftA: round(acc.resourceLeft[0] / battles, 1),
    resourceLeftB: round(acc.resourceLeft[1] / battles, 1),
    wastedA: round(acc.wasted[0] / battles, 1),
    wastedB: round(acc.wasted[1] / battles, 1),
  };
}

export function resourceExperiment({ battles = 600, seed = "resource" } = {}) {
  const ais = ["balanced", "resource", "planner", "random"];
  const strength = {};
  const decisions = {};
  for (const mode of RESOURCE_MODES) {
    strength[mode] = {};
    decisions[mode] = {};
    for (const ai of ais) {
      const acc = emptyTally();
      for (let index = 0; index < battles; index++) {
        tally(mirrorBattle(mode, ai, "balanced", `${seed}-strength`, index), acc);
      }
      strength[mode][ai] = finishTally(acc, battles);
    }
    // Симметрия: одна и та же политика с обеих сторон.
    for (const ai of ["balanced", "resource"]) {
      const acc = emptyTally();
      for (let index = 0; index < battles; index++) {
        tally(mirrorBattle(mode, ai, ai, `${seed}-mirror`, index), acc);
      }
      strength[mode][`${ai}-mirror`] = finishTally(acc, battles);
    }
    // Решения: как часто ИИ бьёт базовой, когда способность доступна.
    for (const ai of ["balanced", "resource", "planner"]) {
      let offers = 0;
      let chosen = 0;
      let affordableBasic = 0;
      setDecisionRecorder((sample) => {
        offers += 1;
        if (sample.chosenSpecial) chosen += 1;
        else affordableBasic += 1;
      });
      for (let index = 0; index < Math.round(battles / 2); index++) {
        mirrorBattle(mode, ai, "balanced", `${seed}-decisions`, index);
      }
      setDecisionRecorder(null);
      decisions[mode][ai] = {
        offers,
        specialShare: pct(chosen, Math.max(1, offers)),
        basicWhenAffordable: pct(affordableBasic, Math.max(1, offers)),
      };
    }
  }
  return { experiment: "resource", battles, seed, strength, decisions };
}


/* ------------------------------------------------------------------ */
/* Тактические ситуации ресурсных моделей                               */
/* ------------------------------------------------------------------ */

const CONTROL_EFFECTS = new Set(["stun", "abilityBlock", "healBlock", "attackDown", "defenseDown", "speedDown", "dot"]);
const SUPPORT_STEPS = new Set(["heal", "shield", "cleanse"]);

function anyStep(steps, predicate) {
  return steps.some((step) => (step.t === "chance" ? step.options.some((option) => anyStep(option, predicate)) : predicate(step)));
}

const abilityTagCache = new Map();
/** Признаки способности: урон, контроль, поддержка, массовость. */
function abilityTags(cardId) {
  if (abilityTagCache.has(cardId)) return abilityTagCache.get(cardId);
  const card = CARD_BY_ID[cardId];
  const steps = card?.ability.steps ?? [];
  const tags = {
    damage: anyStep(steps, (step) => step.t === "damage"),
    control: anyStep(steps, (step) => step.t === "effect" && CONTROL_EFFECTS.has(step.effect)),
    support: anyStep(steps, (step) => SUPPORT_STEPS.has(step.t)),
    aoe: anyStep(steps, (step) => step.target === "allEnemies" || step.target === "allAllies"),
  };
  abilityTagCache.set(cardId, tags);
  return tags;
}

const resourceCap = (mode) =>
  mode === "energy" ? RULES.resource.energyCap : mode === "points" ? RULES.resource.pointsCap : 0;

/** Описание ситуаций: каждая — предикат над зафиксированным решением. */
const RESOURCE_SITUATIONS = [
  {
    id: "tight",
    label: "Ресурса ровно хватает",
    test: (s) => s.cost != null && s.resource >= s.cost && s.resource < s.cost + 20,
  },
  {
    id: "close",
    label: "Почти равный выбор",
    test: (s) => {
      const extra = s.specialUtility - s.basicUtility;
      return extra > 0 && extra < 40;
    },
  },
  {
    id: "negative",
    label: "Базовая выгоднее по полезности",
    test: (s) => s.chosenSpecial === false && s.specialUtility - s.basicUtility <= 0,
  },
  {
    id: "control",
    label: "Способность с контролем использована",
    test: (s) => abilityTags(s.cardId).control && s.chosenSpecial,
  },
  {
    id: "control-skip",
    label: "Способность с контролем отложена",
    test: (s) => abilityTags(s.cardId).control && !s.chosenSpecial,
  },
  {
    id: "support",
    label: "Способность с лечением или щитом использована",
    test: (s) => abilityTags(s.cardId).support && s.chosenSpecial,
  },
  {
    id: "support-skip",
    label: "Способность с лечением или щитом отложена",
    test: (s) => abilityTags(s.cardId).support && !s.chosenSpecial,
  },
  {
    id: "finisher",
    label: "Добивание способностью",
    test: (s) => s.targetHpShare != null && s.targetHpShare <= 0.25 && s.chosenSpecial,
  },
  {
    id: "finisher-basic",
    label: "Добивание базовой атакой",
    test: (s) => s.targetHpShare != null && s.targetHpShare <= 0.25 && !s.chosenSpecial,
  },
  {
    id: "early",
    label: "Способность в начале боя (раунд ≤ 2)",
    test: (s) => s.round <= 2 && s.chosenSpecial,
  },
  {
    id: "late",
    label: "Способность в затяжном бою (раунд ≥ 6)",
    test: (s) => s.round >= 6 && s.chosenSpecial,
  },
  {
    id: "expensive-skip",
    label: "Самая дорогая карта (легендарная) отложила способность",
    test: (s) => CARD_BY_ID[s.cardId]?.rarity === "legendary" && !s.chosenSpecial,
  },
  {
    id: "cheap-use",
    label: "Дешёвая (обычная) карта использовала способность",
    test: (s) => CARD_BY_ID[s.cardId]?.rarity === "common" && s.chosenSpecial,
  },
  {
    id: "overflow",
    label: "Риск переполнения: прибавка уйдёт в потолок",
    test: (s) => !s.chosenSpecial && s.resource + RULES.resource.energyGain > resourceCap(s.mode) - 1 && resourceCap(s.mode) > 0,
  },
  {
    id: "pool-tight",
    label: "Пул почти пуст, но способность взята",
    test: (s) => s.mode === "points" && s.chosenSpecial && s.resource < s.cost * 1.5,
  },
  {
    id: "pool-save",
    label: "Пул с запасом, но способность отложена",
    test: (s) => s.mode === "points" && !s.chosenSpecial && s.resource >= s.cost * 2,
  },
];

function describeSample(sample) {
  const card = CARD_BY_ID[sample.cardId];
  return {
    mode: sample.mode,
    round: sample.round,
    character: CHARACTERS.find((character) => character.id === sample.characterId)?.name ?? sample.characterId,
    rarity: card?.rarity ?? "?",
    ability: card?.ability.text ?? "",
    tags: Object.entries(abilityTags(sample.cardId)).filter(([, value]) => value).map(([key]) => key).join(", "),
    abilityName: card?.name ?? sample.cardId,
    resource: sample.resource,
    cost: sample.cost,
    basicUtility: round(sample.basicUtility, 1),
    specialUtility: round(sample.specialUtility, 1),
    extra: round(sample.specialUtility - sample.basicUtility, 1),
    target: sample.targetName,
    targetHpShare: sample.targetHpShare != null ? pct(sample.targetHpShare, 1) : null,
    chosen: sample.chosenSpecial ? "способность" : "базовая атака",
  };
}

/** Тактические ситуации по каждой модели оплаты: живые примеры из боёв. */
export function resourceScenarios({ battles = 400, seed = "resource-scenarios", examples = 3 } = {}) {
  const result = {};
  for (const mode of RESOURCE_MODES) {
    const situations = new Map(RESOURCE_SITUATIONS.map((definition) => [definition.id, { id: definition.id, label: definition.label, count: 0, used: 0, examples: [] }]));
    const extras = [];
    const byRarity = new Map(RARITIES.map((rarity) => [rarity, { offers: 0, used: 0 }]));
    let offers = 0;
    let used = 0;
    let resourceSum = 0;
    let costSum = 0;
    let atCap = 0;
    let actions = 0;
    let turns = 0;
    let specials = 0;
    let waste = 0;
    let rounds = 0;
    setDecisionRecorder((raw) => {
      if (raw.side !== 0) return;
      const sample = { ...raw, mode };
      offers += 1;
      if (sample.chosenSpecial) used += 1;
      const rarityRow = byRarity.get(CARD_BY_ID[sample.cardId]?.rarity);
      if (rarityRow) {
        rarityRow.offers += 1;
        if (sample.chosenSpecial) rarityRow.used += 1;
      }
      extras.push(sample.specialUtility - sample.basicUtility);
      resourceSum += sample.resource ?? 0;
      costSum += sample.cost ?? 0;
      const cap = resourceCap(mode);
      if (cap > 0 && (sample.resource ?? 0) >= cap - 1) atCap += 1;
      for (const definition of RESOURCE_SITUATIONS) {
        if (!definition.test(sample)) continue;
        const bucket = situations.get(definition.id);
        bucket.count += 1;
        if (sample.chosenSpecial) bucket.used += 1;
        if (bucket.examples.length < examples) bucket.examples.push(describeSample(sample));
      }
    });
    for (let index = 0; index < battles; index++) {
      const outcome = mirrorBattle(mode, "resource", "balanced", `${seed}-${mode}`, index);
      actions += outcome.actions;
      rounds += outcome.rounds;
      waste += outcome.resourceWasted[0];
      for (const fighter of outcome.fighters) {
        if (fighter.side !== 0) continue;
        turns += fighter.stats.turns;
        specials += fighter.stats.specialUses;
      }
    }
    setDecisionRecorder(null);
    extras.sort((a, b) => a - b);
    const skipped = offers - used;
    const forced = turns - specials - skipped;
    result[mode] = {
      battles,
      perBattle: {
        offers: round(offers / battles, 2),
        used: round(used / battles, 2),
        skipped: round(skipped / battles, 2),
        forcedBasic: round(forced / battles, 2),
      },
      shareUsed: pct(used, offers),
      shareSkipped: pct(skipped, offers),
      forcedShareOfTurns: pct(forced, turns),
      specialShare: pct(specials, turns),
      avgResourceAtDecision: round(resourceSum / Math.max(1, offers), 1),
      avgCost: round(costSum / Math.max(1, offers), 1),
      atCapShare: pct(atCap, offers),
      overflowWastePerBattle: round(waste / battles, 1),
      extra: {
        median: round(extras[Math.floor(extras.length / 2)] ?? 0, 1),
        p10: round(extras[Math.floor(extras.length * 0.1)] ?? 0, 1),
        p90: round(extras[Math.floor(extras.length * 0.9)] ?? 0, 1),
        shareNegative: pct(extras.filter((value) => value <= 0).length, Math.max(1, extras.length)),
        shareBelow40: pct(extras.filter((value) => value > 0 && value < 40).length, Math.max(1, extras.length)),
      },
      avgActions: round(actions / battles, 2),
      avgRounds: round(rounds / battles, 2),
      byRarity: Object.fromEntries(
        [...byRarity.entries()].map(([rarity, row]) => [
          rarity,
          { offers: row.offers, used: row.used, shareUsed: pct(row.used, row.offers), offersPerBattle: round(row.offers / battles, 2) },
        ]),
      ),
      situations: [...situations.values()],
    };
  }
  return { experiment: "resource-scenarios", battles, seed, modes: result };
}

/** Персонажи и роли по каждой модели оплаты. */
export function resourceBalance({ battles = 1200, seed = "resource-balance" } = {}) {
  const result = {};
  for (const mode of RESOURCE_MODES) {
    const rng = createRng(`${seed}-${mode}`);
    const perCharacter = {};
    const perComposition = {};
    for (const character of CHARACTERS) perCharacter[character.id] = { appearances: 0, wins: 0 };
    let caps = 0;
    let actions = 0;
    for (let index = 0; index < battles; index++) {
      const left = sampleTeam(rng, { rarity: "mixed" });
      const right = sampleTeam(rng, { rarity: "mixed" });
      const outcome = simulateBattle(left, right, rng, { resourceMode: mode });
      if (outcome.endedBy === "cap") caps += 1;
      actions += outcome.actions;
      if (outcome.winner !== 0 && outcome.winner !== 1) continue;
      const composition = roleKey(left);
      perComposition[composition] ??= { appearances: 0, wins: 0 };
      perComposition[composition].appearances += 1;
      if (outcome.winner === 0) perComposition[composition].wins += 1;
      if (outcome.winner === 0) {
        for (const spec of left) {
          perCharacter[spec.characterId].appearances += 1;
          perCharacter[spec.characterId].wins += 1;
        }
      } else {
        for (const spec of left) perCharacter[spec.characterId].appearances += 1;
      }
    }
    const rates = Object.entries(perCharacter)
      .filter(([, row]) => row.appearances > 0)
      .map(([id, row]) => ({
        id,
        name: CHARACTERS.find((character) => character.id === id).name,
        winRate: pct(row.wins, row.appearances),
      }))
      .sort((a, b) => b.winRate - a.winRate);
    result[mode] = {
      battles,
      capRate: pct(caps, battles),
      avgActions: round(actions / battles),
      characterSpread: { min: rates[rates.length - 1]?.winRate, max: rates[0]?.winRate, stdev: round(stdev(rates.map((row) => row.winRate))) },
      characters: rates,
      compositions: Object.entries(perComposition)
        .map(([composition, row]) => ({ composition, appearances: row.appearances, winRate: pct(row.wins, row.appearances) }))
        .sort((a, b) => b.winRate - a.winRate),
    };
  }
  return { experiment: "resource-balance", battles, modes: result };
}


/** Насколько успех команды зависит от использования дорогих способностей. */
export function resourceDependency({ battles = 1500, seed = "resource-dependency" } = {}) {
  const result = {};
  for (const mode of RESOURCE_MODES) {
    const rng = createRng(`${seed}-${mode}`);
    let wins = 0;
    let legendaryBattles = 0;
    let legendaryWins = 0;
    let noLegendaryBattles = 0;
    let noLegendaryWins = 0;
    let usesSum = 0;
    let usesWins = 0;
    let usesSq = 0;
    const buckets = new Map();
    for (let index = 0; index < battles; index++) {
      const left = sampleTeam(rng, { rarity: "mixed" });
      const right = sampleTeam(rng, { rarity: "mixed" });
      const outcome = simulateBattle(left, right, rng, { resourceMode: mode });
      if (outcome.winner !== 0 && outcome.winner !== 1) continue;
      const win = outcome.winner === 0 ? 1 : 0;
      wins += win;
      const own = outcome.fighters.filter((fighter) => fighter.side === 0);
      const legendary = own.filter((fighter) => CARD_BY_ID[fighter.cardId]?.rarity === "legendary");
      const legendaryUses = legendary.reduce((sum, fighter) => sum + fighter.stats.specialUses, 0);
      const uses = own.reduce((sum, fighter) => sum + fighter.stats.specialUses, 0);
      usesSum += uses;
      usesWins += uses * win;
      usesSq += uses * uses;
      if (legendaryUses > 0) {
        legendaryBattles += 1;
        legendaryWins += win;
      } else {
        noLegendaryBattles += 1;
        noLegendaryWins += win;
      }
      const bucket = Math.min(6, uses);
      const row = buckets.get(bucket) ?? { battles: 0, wins: 0 };
      row.battles += 1;
      row.wins += win;
      buckets.set(bucket, row);
    }
    const n = wins + (battles - wins);
    const meanUses = usesSum / battles;
    const meanWin = wins / battles;
    const cov = usesWins / battles - meanUses * meanWin;
    const varUses = usesSq / battles - meanUses * meanUses;
    const varWin = meanWin * (1 - meanWin);
    result[mode] = {
      battles: n,
      winRateA: pct(wins, n),
      legendaryShare: pct(legendaryBattles, n),
      winRateWithLegendary: pct(legendaryWins, legendaryBattles),
      winRateWithoutLegendary: pct(noLegendaryWins, noLegendaryBattles),
      avgSpecialUses: round(usesSum / n, 2),
      correlationUsesWin: round(varUses > 0 && varWin > 0 ? cov / Math.sqrt(varUses * varWin) : 0, 3),
      byUses: [...buckets.entries()]
        .sort((a, b) => a[0] - b[0])
        .map(([uses, row]) => ({ uses, battles: row.battles, winRate: pct(row.wins, row.battles) })),
    };
  }
  return { experiment: "resource-dependency", battles, seed, modes: result };
}

/** Влияние ресурса на ценность скорости. */
export function resourceSpeed({ battles = 1200, seed = "resource-speed" } = {}) {
  const result = {};
  for (const mode of RESOURCE_MODES) {
    result[mode] = [0.9, 1, 1.1].map((bias) => {
      const rng = createRng(`${seed}-${mode}-${bias}`);
      let wins = 0;
      for (let index = 0; index < battles; index++) {
        const left = sampleTeam(rng, { rarity: "mixed" });
        const right = sampleTeam(rng, { rarity: "mixed" });
        const outcome = simulateBattle(left, right, rng, { resourceMode: mode, speedBias: [bias, 1] });
        if (outcome.winner === 0) wins += 1;
      }
      return { bias, winRateA: pct(wins, battles) };
    });
  }
  return { experiment: "resource-speed", battles, modes: result };
}

/* ------------------------------------------------------------------ */
/* 5. Ручной прогон: необязательные примеры «игрок vs ИИ»               */
/* ------------------------------------------------------------------ */

export function duelExample({ squad = ["anton_mosalev", "danila_polushin", "nikita_bogadov"], policy = "balanced", seed = "duel", runs = 5 } = {}) {
  const results = [];
  for (let index = 0; index < runs; index++) {
    const specs = team(squad);
    const outcomeA = simulateBattle(specs, specs, createRng(`${seed}-${index}`), { policies: ["planner", policy] });
    results.push({ seed: `${seed}-${index}`, winner: outcomeA.winner, rounds: outcomeA.rounds, actions: outcomeA.actions, hpLeft: outcomeA.hpLeftPct });
  }
  return { experiment: "duel", squad, policy, results };
}

/* ------------------------------------------------------------------ */
/* Запуск из командной строки                                           */
/* ------------------------------------------------------------------ */

if (import.meta.url === `file://${process.argv[1]}`) {
  const command = process.argv[2] ?? "turn-model";
  const payload =
    command === "turn-model"
      ? turnModelExperiment({ battles: 2000, speedBattles: 1000 })
      : command === "abilities"
        ? abilityAnalysis({ battlesPerRarity: 600 })
        : command === "team-rules"
          ? teamRuleExperiment({ battles: 1500 })
          : command === "skill"
            ? skillExperiment({ battles: 80 })
            : null;
  process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
}
