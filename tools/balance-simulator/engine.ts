import catalog from "../../lib/catalog.json" with { type: "json" };
import { experimentalStats } from "./config.js";

export type Mode = "control" | "cards";
export type StatName = "attack" | "defense" | "speed" | "penetration";
type Target = "self" | "enemy" | "team";
type DamageKind = "normal" | "fixed" | "direct";
type Step =
  | { type: "stat"; target: Target; stat: Exclude<StatName, "penetration">; value: number; duration: number }
  | { type: "penetration"; value: number; duration: number }
  | { type: "ward"; value: number; duration: number }
  | { type: "heal"; target: "self"; value: number }
  | { type: "strike"; kind: DamageKind; value?: number; hits?: number }
  | { type: "regen"; value: number; duration: number; ticks: number }
  | { type: "random"; options: Step[][]; rolls: number };

export type AbilityDefinition = { cardId: string; steps: Step[] };
type Card = (typeof catalog.cards)[number];

const stat = (target: Target, name: "attack" | "defense" | "speed", value: number, duration: number): Step => ({ type: "stat", target, stat: name, value, duration });
const pen = (value: number, duration: number): Step => ({ type: "penetration", value, duration });
const ward = (value: number, duration: number): Step => ({ type: "ward", value, duration });
const healStep = (value: number): Step => ({ type: "heal", target: "self", value });
const hit = (kind: DamageKind, value?: number, hits = 1): Step => ({ type: "strike", kind, value, hits });
const regen = (value: number, duration: number, ticks: number): Step => ({ type: "regen", value, duration, ticks });
const random = (options: Step[][], rolls = 1): Step => ({ type: "random", options, rolls });
const buff = (attack = 0, defense = 0, speed = 0, duration = 1): Step[] => [
  ...(attack ? [stat("self", "attack", attack, duration)] : []),
  ...(defense ? [stat("self", "defense", defense, duration)] : []),
  ...(speed ? [stat("self", "speed", speed, duration)] : []),
];
const team = (attack = 0, defense = 0, duration = 1): Step[] => [
  ...(attack ? [stat("team", "attack", attack, duration)] : []),
  ...(defense ? [stat("team", "defense", defense, duration)] : []),
];

/** Explicit card-ID registry. It is intentionally separate from catalog JSON. */
export const abilityRegistry: Record<string, AbilityDefinition> = {
  C001: { cardId: "C001", steps: buff(0, 2) },
  C002: { cardId: "C002", steps: [stat("enemy", "attack", -2, 1)] },
  C003: { cardId: "C003", steps: buff(1, 0, 2, 2) },
  C004: { cardId: "C004", steps: buff(0, 3, 0, 2) },
  C005: { cardId: "C005", steps: [hit("normal", undefined, 2)] },
  C006: { cardId: "C006", steps: buff(0, 2) },
  C007: { cardId: "C007", steps: [stat("enemy", "speed", -2, 1)] },
  C008: { cardId: "C008", steps: buff(2, 2) },
  C009: { cardId: "C009", steps: team(0, 2) },
  C010: { cardId: "C010", steps: [...buff(0, 3, 0, 2), healStep(4)] },
  C011: { cardId: "C011", steps: buff(2) },
  C012: { cardId: "C012", steps: [stat("enemy", "defense", -2, 1)] },
  C013: { cardId: "C013", steps: buff(2, 0, 1, 2) },
  C014: { cardId: "C014", steps: [hit("direct", 5), healStep(3)] },
  C015: { cardId: "C015", steps: [...buff(3, 0, 0, 2), pen(2, 2)] },
  C016: { cardId: "C016", steps: buff(0, 2) },
  C017: { cardId: "C017", steps: [hit("fixed", 4)] },
  C018: { cardId: "C018", steps: [hit("direct", 5)] },
  C019: { cardId: "C019", steps: [...buff(0, 3, 0, 2), ward(1, 2)] },
  C020: { cardId: "C020", steps: [healStep(5), ...buff(0, 3, 0, 2)] },
  C021: { cardId: "C021", steps: buff(0, 2) },
  C022: { cardId: "C022", steps: [random([[stat("self", "attack", 2, 2)], [stat("self", "defense", 2, 2)]])] },
  C023: { cardId: "C023", steps: [healStep(4), ...buff(1)] },
  C024: { cardId: "C024", steps: [random([[hit("direct", 6)], [healStep(6)]])] },
  C025: { cardId: "C025", steps: [random([[hit("direct", 3)], [healStep(3)]], 3)] },
  C026: { cardId: "C026", steps: buff(2) },
  C027: { cardId: "C027", steps: [stat("enemy", "speed", -2, 1)] },
  C028: { cardId: "C028", steps: [hit("fixed", 4, 2)] },
  C029: { cardId: "C029", steps: [...buff(0, 3, 0, 2), healStep(3)] },
  C030: { cardId: "C030", steps: [hit("direct", 6), ...buff(0, 2)] },
  C031: { cardId: "C031", steps: [stat("enemy", "attack", -2, 1)] },
  C032: { cardId: "C032", steps: [hit("direct", 4)] },
  C033: { cardId: "C033", steps: [stat("enemy", "attack", -2, 2), stat("enemy", "speed", -1, 2)] },
  C034: { cardId: "C034", steps: [hit("direct", 5), stat("enemy", "speed", -2, 1)] },
  C035: { cardId: "C035", steps: [hit("fixed", 3, 3)] },
  C036: { cardId: "C036", steps: buff(0, 0, 2) },
  C037: { cardId: "C037", steps: buff(2) },
  C038: { cardId: "C038", steps: buff(2, 2) },
  C039: { cardId: "C039", steps: [hit("fixed", 4, 2)] },
  C040: { cardId: "C040", steps: [hit("direct", 6)] },
  C041: { cardId: "C041", steps: [healStep(3)] },
  C042: { cardId: "C042", steps: buff(1, 2) },
  C043: { cardId: "C043", steps: team(2) },
  C044: { cardId: "C044", steps: [hit("fixed", 5), ...buff(0, 2)] },
  C045: { cardId: "C045", steps: [hit("fixed", 5), healStep(4), ...buff(2)] },
  C046: { cardId: "C046", steps: [healStep(3)] },
  C047: { cardId: "C047", steps: buff(0, 2) },
  C048: { cardId: "C048", steps: buff(0, 0, 2, 2) },
  C049: { cardId: "C049", steps: [stat("enemy", "attack", -2, 1), stat("enemy", "speed", -1, 1)] },
  C050: { cardId: "C050", steps: [healStep(5), ...buff(0, 2, 1, 2)] },
  C051: { cardId: "C051", steps: buff(2) },
  C052: { cardId: "C052", steps: buff(0, 3) },
  C053: { cardId: "C053", steps: [healStep(4), ...buff(1)] },
  C054: { cardId: "C054", steps: [...buff(0, 2, 0, 2), regen(1, 2, 2)] },
  C055: { cardId: "C055", steps: [healStep(5), ...buff(2, 2)] },
  C056: { cardId: "C056", steps: buff(0, 2) },
  C057: { cardId: "C057", steps: [stat("enemy", "attack", -2, 1)] },
  C058: { cardId: "C058", steps: team(0, 2) },
  C059: { cardId: "C059", steps: [hit("direct", 5), ...buff(0, 2)] },
  C060: { cardId: "C060", steps: [...team(2, 2), healStep(3)] },
  C061: { cardId: "C061", steps: [healStep(3)] },
  C062: { cardId: "C062", steps: buff(0, 2, 1) },
  C063: { cardId: "C063", steps: [...buff(0, 2), stat("enemy", "attack", -2, 1)] },
  C064: { cardId: "C064", steps: [...buff(0, 3, 0, 2), healStep(3)] },
  C065: { cardId: "C065", steps: [...buff(0, 3, 0, 2), stat("enemy", "attack", -2, 2), healStep(4)] },
  C066: { cardId: "C066", steps: buff(0, 0, 2) },
  C067: { cardId: "C067", steps: [stat("enemy", "attack", -2, 1)] },
  C068: { cardId: "C068", steps: buff(1, 0, 2, 2) },
  C069: { cardId: "C069", steps: [random([[hit("direct", 6)], [healStep(5)], [...buff(2, 2)]])] },
  C070: { cardId: "C070", steps: [hit("fixed", 5), healStep(4), ...buff(0, 0, 2)] },
  C071: { cardId: "C071", steps: [stat("enemy", "attack", -2, 1)] },
  C072: { cardId: "C072", steps: buff(2, 1) },
  C073: { cardId: "C073", steps: [hit("direct", 5), healStep(3)] },
  C074: { cardId: "C074", steps: team(2) },
  C075: { cardId: "C075", steps: [hit("direct", 6), healStep(4), ...buff(2)] },
  C076: { cardId: "C076", steps: [stat("enemy", "attack", -2, 1)] },
  C077: { cardId: "C077", steps: buff(0, 2, 1) },
  C078: { cardId: "C078", steps: [stat("enemy", "attack", -2, 1), stat("self", "attack", 2, 1)] },
  C079: { cardId: "C079", steps: [hit("direct", 6)] },
  C080: { cardId: "C080", steps: [stat("enemy", "attack", -2, 1), stat("enemy", "speed", -1, 1), stat("self", "defense", 3, 1), healStep(4)] },
};

export function createRng(seed: number | string): () => number {
  let state = typeof seed === "number" ? seed >>> 0 : hashSeed(seed);
  if (state === 0) state = 0x6d2b79f5;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function hashSeed(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) hash = Math.imul(hash ^ value.charCodeAt(i), 16777619);
  return hash >>> 0;
}

export type Fighter = {
  instanceId: string;
  characterId: string;
  cardId: string | null;
  rarity: string | null;
  name: string;
  maxHp: number;
  hp: number;
  base: { attack: number; defense: number; speed: number };
  effects: Effect[];
  guard: boolean;
  wardUsedRound: number;
  readyRound: number;
  alive: boolean;
};
export type Effect = { key: string; sourceId: string; stat: StatName | "ward" | "regen"; value: number; roundsLeft: number };
export type Team = { fighters: Fighter[]; activeId: string; consecutivePasses: number };
export type Battle = { teams: [Team, Team]; round: number; ended: boolean; winner: 0 | 1 | "draw" | null };
/**
 * Счётчики действий бойцов за все бои прогона.
 *
 * Только наблюдение: значения ни на что не влияют и математику боя не меняют.
 */
export type ActionTotals = {
  /** Обычные атаки. */
  attack: number;
  /** Применения способностей карт. */
  ability: number;
  /** Действия «Защита». */
  defend: number;
  /** Смены активного бойца на резервного. */
  switch: number;
  /** Из атак — те, что нанесли урон (не промах и не нулевой результат). */
  damagingAttack: number;
  /** Из способностей — те, что нанесли урон цели. */
  damagingAbility: number;
  /** Суммарный урон всех действий обеих сторон. */
  damage: number;
};
/** Средние значения счётчиков действий на один бой. */
export type ActionAverages = ActionTotals & { damagingAction: number };
export type BattleMetrics = {
  card: Record<string, { appearances: number; wins: number; abilityUses: number; battlesUsed: number; damageDealt: number; damageReceived: number; healing: number; effectiveAbilityValue: number }>;
  character: Record<string, { appearances: number; wins: number; damageDealt: number; damageReceived: number; survivors: number }>;
  combinations: Record<string, { appearances: number; wins: number }>;
  abilitiesUsed: Record<string, number>;
  actions: ActionTotals;
};
export type SimulationResult = {
  seed: number | string;
  mode: Mode;
  battles: number;
  wins: [number, number];
  draws: number;
  avgRounds: number;
  avgActionsPerBattle: ActionAverages;
  metrics: BattleMetrics;
  recentOutcomes: { winner: 0 | 1 | "draw"; rounds: number }[];
};

export function emptyActionTotals(): ActionTotals {
  return { attack: 0, ability: 0, defend: 0, switch: 0, damagingAttack: 0, damagingAbility: 0, damage: 0 };
}

export function emptyMetrics(): BattleMetrics {
  return { card: {}, character: {}, combinations: {}, abilitiesUsed: {}, actions: emptyActionTotals() };
}
const cardMetric = (metrics: BattleMetrics, id: string) => metrics.card[id] ??= { appearances: 0, wins: 0, abilityUses: 0, battlesUsed: 0, damageDealt: 0, damageReceived: 0, healing: 0, effectiveAbilityValue: 0 };
const charMetric = (metrics: BattleMetrics, id: string) => metrics.character[id] ??= { appearances: 0, wins: 0, damageDealt: 0, damageReceived: 0, survivors: 0 };

export function validateConfig(): string[] {
  const errors: string[] = [];
  const chars = new Set(catalog.characters.map((entry) => entry.id));
  if (catalog.version !== "1.5") errors.push(`Expected catalog 1.5, got ${catalog.version}`);
  if (catalog.cards.length !== 80) errors.push(`Expected 80 cards, got ${catalog.cards.length}`);
  if (catalog.characters.length !== 16) errors.push(`Expected 16 characters, got ${catalog.characters.length}`);
  if (Object.keys(abilityRegistry).length !== catalog.cards.length) errors.push("Ability registry must cover all cards exactly once");
  for (const id of Object.keys(abilityRegistry)) if (!catalog.cards.some((card) => card.id === id)) errors.push(`Unknown ability ID ${id}`);
  for (const id of chars) if (!experimentalStats[id]) errors.push(`Missing experimental stats for ${id}`);
  for (const id of Object.keys(experimentalStats)) if (!chars.has(id)) errors.push(`Unknown experimental character ${id}`);
  for (const card of catalog.cards) if (!abilityRegistry[card.id]) errors.push(`Missing ability ${card.id}`);
  for (const card of catalog.cards) {
    const rarity = catalog.rarities.find((entry) => entry.id === card.rarity);
    if (!rarity || card.ability.cooldown !== rarity.cooldown) errors.push(`${card.id}: cooldown does not match approved rarity cooldown`);
  }
  const counts = new Map<string, number>();
  for (const card of catalog.cards) counts.set(card.characterId, (counts.get(card.characterId) ?? 0) + 1);
  for (const [id, count] of counts) if (count !== 5) errors.push(`${id} has ${count} cards, expected 5`);
  return errors;
}

export function makeTestDecks(): Card[][] {
  const orderedCharacters = catalog.characters.map((character) => character.id);
  const decks: Card[][] = [];
  for (let a = 0; a < orderedCharacters.length - 2; a++) {
    for (let b = a + 1; b < orderedCharacters.length - 1; b++) {
      for (let c = b + 1; c < orderedCharacters.length; c++) {
        const characters = [orderedCharacters[a], orderedCharacters[b], orderedCharacters[c]];
        const cards = characters.flatMap((characterId) => catalog.rarities.map((rarity) => {
          const card = catalog.cards.find((candidate) => candidate.characterId === characterId && candidate.rarity === rarity.id);
          if (!card) throw new Error(`Missing ${rarity.id} card for ${characterId}`);
          return card;
        }));
        decks.push(cards);
      }
    }
  }
  return decks;
}

function makeFighter(characterId: string, instanceId: string, card: Card | null): Fighter {
  const stats = experimentalStats[characterId];
  const character = catalog.characters.find((entry) => entry.id === characterId)!;
  return { instanceId, characterId, cardId: card?.id ?? null, rarity: card?.rarity ?? null, name: character.name, maxHp: stats.hp, hp: stats.hp,
    base: { attack: stats.attack, defense: stats.defense, speed: stats.speed }, effects: [], guard: false, wardUsedRound: -1, readyRound: 1, alive: true };
}

function makeTeam(characters: string[], cards: (Card | null)[], side: number): Team {
  const fighters = characters.map((id, index) => makeFighter(id, `${side}-${index}-${cards[index]?.id ?? id}`, cards[index]));
  return { fighters, activeId: fighters[0].instanceId, consecutivePasses: 0 };
}
const activeFighter = (team: Team) => team.fighters.find((fighter) => fighter.instanceId === team.activeId && fighter.alive)!;
const alive = (team: Team) => team.fighters.filter((fighter) => fighter.alive);
function totalStat(fighter: Fighter, statName: StatName | "ward"): number {
  return (fighter.base[statName as keyof Fighter["base"]] ?? 0) + fighter.effects.filter((effect) => effect.stat === statName).reduce((sum, effect) => sum + effect.value, 0);
}
function effectiveDefense(target: Fighter, attacker: Fighter): number {
  const defense = totalStat(target, "defense");
  const penetration = totalStat(attacker, "penetration");
  return penetration > 0 ? Math.max(0, defense - penetration) : defense;
}
export function dodgeChance(attackerSpeed: number, defenderSpeed: number): number {
  return Math.min(0.2, Math.max(0, defenderSpeed - attackerSpeed) * 0.02);
}
export function chooseFirstBySpeed(speedA: number, speedB: number, rng: () => number): 0 | 1 {
  return speedA === speedB ? (rng() < 0.5 ? 0 : 1) : speedA > speedB ? 0 : 1;
}
export function ordinaryDamage(attack: number, defense: number): number { return Math.max(1, attack - defense); }
export function fixedDamage(value: number, defense: number, penetration = 0): number {
  return Math.max(1, value - (penetration > 0 ? Math.max(0, defense - penetration) : defense));
}
export function applyCritical(damage: number, isCritical: boolean): number { return isCritical ? Math.ceil(damage * 1.5) : damage; }
export function defendDamage(damage: number): number { return Math.ceil(damage * 0.5); }

type Context = { rng: () => number; metrics: BattleMetrics; round: number; teamIndex: number; enemyIndex: number; battle: Battle; targetEnemyId: string };
function applyEffect(target: Fighter, source: Fighter, effectKey: string, statName: StatName | "ward" | "regen", value: number, duration: number): void {
  const key = `${source.instanceId}:${effectKey}`;
  const current = target.effects.find((effect) => effect.key === key);
  if (current) { current.value = Math.abs(value) > Math.abs(current.value) ? value : current.value; current.roundsLeft = duration; }
  else target.effects.push({ key, sourceId: source.instanceId, stat: statName, value, roundsLeft: duration });
}
function applyHealing(target: Fighter, value: number, metrics: BattleMetrics, source: Fighter): number {
  if (!target.alive || target.hp <= 0) return 0;
  const amount = Math.min(value, target.maxHp - target.hp);
  target.hp += amount;
  if (source.cardId) cardMetric(metrics, source.cardId).healing += amount;
  return amount;
}
function ensureAliveTarget(team: Team): Fighter | undefined { return team.fighters.find((fighter) => fighter.instanceId === team.activeId && fighter.alive); }
function promote(team: Team, rng: () => number): void {
  if (team.fighters.some((fighter) => fighter.instanceId === team.activeId && fighter.alive)) return;
  const reserves = alive(team);
  if (!reserves.length) return;
  reserves.sort((a, b) => scoreFighter(b) - scoreFighter(a) || a.instanceId.localeCompare(b.instanceId));
  team.activeId = reserves[0].instanceId;
  void rng;
}
function scoreFighter(fighter: Fighter): number {
  return fighter.hp * 0.22 + totalStat(fighter, "speed") * 1.2 + totalStat(fighter, "attack") + (fighter.cardId ? abilityValue(abilityRegistry[fighter.cardId]) * 0.12 : 0);
}
function abilityValue(ability: AbilityDefinition): number {
  return ability.steps.reduce((sum, step) => {
    if (step.type === "strike") return sum + (step.kind === "normal" ? 7 : (step.value ?? 0)) * (step.hits ?? 1) * (step.kind === "direct" ? 1 : 0.65);
    if (step.type === "heal") return sum + step.value * 0.8;
    if (step.type === "stat" || step.type === "penetration" || step.type === "ward") return sum + Math.abs(step.value) * step.duration * (step.type === "stat" && step.stat === "defense" ? 1.4 : 1.1);
    if (step.type === "regen") return sum + step.value * step.ticks;
    if (step.type === "random") return sum + Math.max(...step.options.map((option) => option.reduce((v, child) => v + (child.type === "strike" ? (child.value ?? 7) * (child.hits ?? 1) : child.type === "heal" ? child.value : 4), 0)));
    return sum;
  }, 0);
}
function applyDamage(target: Fighter, source: Fighter, raw: number, ctx: Context): number {
  if (!target.alive) return 0;
  let amount = Math.max(1, raw);
  if (target.guard) { amount = defendDamage(amount); target.guard = false; }
  if (target.wardUsedRound !== ctx.round) {
    const reduction = totalStat(target, "ward");
    if (reduction > 0) { amount = Math.max(1, amount - reduction); target.wardUsedRound = ctx.round; }
  }
  amount = Math.min(target.hp, amount);
  ctx.metrics.actions.damage += amount;
  target.hp -= amount;
  if (target.hp <= 0) { target.hp = 0; target.alive = false; }
  if (source.cardId) cardMetric(ctx.metrics, source.cardId).damageDealt += amount;
  if (target.cardId) cardMetric(ctx.metrics, target.cardId).damageReceived += amount;
  charMetric(ctx.metrics, source.characterId).damageDealt += amount;
  charMetric(ctx.metrics, target.characterId).damageReceived += amount;
  return amount;
}
function resolveStrike(source: Fighter, target: Fighter, kind: DamageKind, value: number | undefined, ctx: Context): number {
  if (!source.alive || !target.alive) return 0;
  const direct = kind === "direct";
  if (!direct && ctx.rng() < dodgeChance(totalStat(source, "speed"), totalStat(target, "speed"))) return 0;
  const penetration = totalStat(source, "penetration");
  const defense = totalStat(target, "defense");
  const baseDamage = kind === "normal"
    ? ordinaryDamage(totalStat(source, "attack"), effectiveDefense(target, source))
    : kind === "fixed" ? fixedDamage(value ?? 1, defense, penetration) : Math.max(1, value ?? 1);
  const critical = !direct && ctx.rng() < 0.1;
  return applyDamage(target, source, applyCritical(baseDamage, critical), ctx);
}
function applySteps(source: Fighter, ctx: Context, steps: Step[]): void {
  for (const step of steps) {
    const ownTeam = ctx.battle.teams[ctx.teamIndex];
    const enemyTeam = ctx.battle.teams[ctx.enemyIndex];
    const enemy = enemyTeam.fighters.find((fighter) => fighter.instanceId === ctx.targetEnemyId && fighter.alive);
    if (step.type === "random") {
      for (let i = 0; i < step.rolls; i++) {
        if (!enemyTeam.fighters.some((fighter) => fighter.instanceId === ctx.targetEnemyId && fighter.alive)) break;
        const index = Math.floor(ctx.rng() * step.options.length);
        applySteps(source, ctx, step.options[index]);
      }
    } else if (step.type === "strike") {
      for (let hitIndex = 0; hitIndex < (step.hits ?? 1); hitIndex++) {
        const target = enemyTeam.fighters.find((fighter) => fighter.instanceId === ctx.targetEnemyId && fighter.alive);
        if (!target) break;
        resolveStrike(source, target, step.kind, step.value, ctx);
        if (!target.alive) break;
      }
      promote(enemyTeam, ctx.rng);
    } else if (step.type === "heal") applyHealing(source, step.value, ctx.metrics, source);
    else if (step.type === "regen") {
      applyEffect(source, source, "periodic-heal", "regen", step.value, step.duration);
    } else if (step.type === "ward") {
      for (const target of [source]) applyEffect(target, source, "incoming-reduction", "ward", step.value, step.duration);
    } else if (step.type === "penetration") applyEffect(source, source, "penetration", "penetration", step.value, step.duration);
    else if (step.type === "stat") {
      const targets = step.target === "self" ? [source] : step.target === "enemy" ? (enemy ? [enemy] : []) : alive(ownTeam);
      for (const target of targets) applyEffect(target, source, `stat:${step.stat}`, step.stat, step.value, step.duration);
    }
  }
}

function canUseAbility(fighter: Fighter, round: number): boolean {
  return !!fighter.cardId && round >= fighter.readyRound && !!abilityRegistry[fighter.cardId];
}
function expectedAttack(attacker: Fighter, defender: Fighter): number {
  const raw = ordinaryDamage(totalStat(attacker, "attack"), effectiveDefense(defender, attacker));
  return raw * (1 - dodgeChance(totalStat(attacker, "speed"), totalStat(defender, "speed"))) * 1.05;
}
function estimateAbility(fighter: Fighter, enemy: Fighter, team: Team): number {
  if (!fighter.cardId) return 0;
  const ability = abilityRegistry[fighter.cardId];
  let value = 0;
  for (const step of ability.steps) {
    if (step.type === "strike") {
      const n = step.hits ?? 1;
      const damage = step.kind === "normal" ? expectedAttack(fighter, enemy) : step.kind === "direct" ? (step.value ?? 0) : fixedDamage(step.value ?? 1, effectiveDefense(enemy, fighter), totalStat(fighter, "penetration")) * (1 - dodgeChance(totalStat(fighter, "speed"), totalStat(enemy, "speed"))) * 1.05;
      value += damage * n;
    } else if (step.type === "heal") value += Math.min(step.value, fighter.maxHp - fighter.hp) * 1.15;
    else if (step.type === "stat") {
      const target = step.target === "enemy" ? enemy : fighter;
      const coefficient = step.stat === "attack" ? 2 : step.stat === "defense" ? 1.6 : 1.25;
      value += step.value * coefficient * step.duration * (step.target === "enemy" ? -1 : 1);
      if (step.target === "team") value += step.value * coefficient * Math.max(0, alive(team).length - 1) * 0.7;
      void target;
    } else if (step.type === "penetration") value += step.value * step.duration * 1.2;
    else if (step.type === "ward") value += step.value * step.duration * 1.8;
    else if (step.type === "regen") value += Math.min(step.ticks * step.value, fighter.maxHp - fighter.hp) * 0.75;
    else if (step.type === "random") value += step.options.reduce((sum, option) => sum + estimateSteps(option, fighter, enemy), 0) / step.options.length * step.rolls;
  }
  return value;
}
function estimateSteps(steps: Step[], fighter: Fighter, enemy: Fighter): number {
  return steps.reduce((sum, step) => {
    if (step.type === "strike") return sum + (step.kind === "direct" ? step.value ?? 0 : step.kind === "fixed" ? fixedDamage(step.value ?? 1, totalStat(enemy, "defense"), totalStat(fighter, "penetration")) : expectedAttack(fighter, enemy)) * (step.hits ?? 1);
    if (step.type === "heal") return sum + Math.min(step.value, fighter.maxHp - fighter.hp);
    if (step.type === "stat") return sum + step.value * step.duration * (step.target === "enemy" ? -1 : 1) * 1.4;
    return 0;
  }, 0);
}

type Action = "attack" | "ability" | "defend" | "switch" | "pass";
function chooseAction(team: Team, enemyTeam: Team, round: number, temperament: number): { action: Action; replacement?: Fighter } {
  const fighter = activeFighter(team);
  const enemy = activeFighter(enemyTeam);
  const reserves = alive(team).filter((entry) => entry.instanceId !== fighter.instanceId);
  const enemyExpected = expectedAttack(enemy, fighter);
  if (reserves.length && fighter.hp <= Math.max(3, fighter.maxHp * (0.22 / temperament)) && enemyExpected >= fighter.hp * 0.65) {
    return { action: "switch", replacement: reserves.sort((a, b) => scoreFighter(b) - scoreFighter(a))[0] };
  }
  if (canUseAbility(fighter, round)) {
    const ability = abilityRegistry[fighter.cardId!];
    const hasHeal = ability.steps.some((step) => step.type === "heal" || step.type === "regen" || (step.type === "random" && step.options.some((option) => option.some((entry) => entry.type === "heal"))));
    if (hasHeal && fighter.hp < fighter.maxHp * 0.5 && estimateAbility(fighter, enemy, team) > 0.1) return { action: "ability" };
    const abilityValue = estimateAbility(fighter, enemy, team);
    const attackValue = expectedAttack(fighter, enemy);
    if (abilityValue > attackValue * temperament) return { action: "ability" };
  }
  const hasDefensiveEffect = fighter.effects.some((effect) => effect.stat === "ward" && effect.roundsLeft > 0);
  if (!fighter.guard && !hasDefensiveEffect && enemyExpected >= Math.max(3, fighter.hp * 0.24 * temperament)) return { action: "defend" };
  return { action: "attack" };
}

function finishOwnTurn(team: Team, round: number, metrics: BattleMetrics): void {
  const actor = activeFighter(team);
  for (const effect of actor.effects.filter((entry) => entry.stat === "regen" && entry.roundsLeft > 0))
    if (actor.alive) applyHealing(actor, effect.value, metrics, actor);
  void round;
}

function takeTurn(battle: Battle, side: number, round: number, rng: () => number, metrics: BattleMetrics, temperament: number, abilitiesUsedThisBattle: Set<string>): void {
  const team = battle.teams[side];
  const enemyTeam = battle.teams[1 - side];
  const actor = activeFighter(team);
  const choice = chooseAction(team, enemyTeam, round, temperament);
  if (choice.action === "switch" && choice.replacement) {
    metrics.actions.switch += 1;
    team.activeId = choice.replacement.instanceId;
    finishOwnTurn(team, round, metrics);
    return;
  }
  if (choice.action === "defend") { metrics.actions.defend += 1; actor.guard = true; finishOwnTurn(team, round, metrics); return; }
  if (choice.action === "ability" && actor.cardId) {
    const id = actor.cardId;
    metrics.actions.ability += 1;
    cardMetric(metrics, id).abilityUses++;
    metrics.abilitiesUsed[id] = (metrics.abilitiesUsed[id] ?? 0) + 1;
    abilitiesUsedThisBattle.add(id);
    const before = alive(enemyTeam).reduce((sum, fighter) => sum + fighter.hp, 0);
    const targetEnemyId = activeFighter(enemyTeam).instanceId;
    applySteps(actor, { rng, metrics, round, teamIndex: side, enemyIndex: 1 - side, battle, targetEnemyId }, abilityRegistry[id].steps);
    const after = alive(enemyTeam).reduce((sum, fighter) => sum + fighter.hp, 0);
    const abilityDamage = Math.max(0, before - after);
    if (abilityDamage > 0) metrics.actions.damagingAbility += 1;
    cardMetric(metrics, id).effectiveAbilityValue += abilityDamage;
    const rarity = catalog.rarities.find((entry) => entry.id === actor.rarity)!;
    actor.readyRound = cooldownReadyRound(round, rarity.cooldown);
    finishOwnTurn(team, round, metrics);
    return;
  }
  if (choice.action === "attack") {
    const enemy = activeFighter(enemyTeam);
    metrics.actions.attack += 1;
    const dealt = resolveStrike(actor, enemy, "normal", undefined, { rng, metrics, round, teamIndex: side, enemyIndex: 1 - side, battle, targetEnemyId: enemy.instanceId });
    if (dealt > 0) metrics.actions.damagingAttack += 1;
    promote(enemyTeam, rng);
    finishOwnTurn(team, round, metrics);
  }
}

function removeExpiredEffects(battle: Battle): void {
  for (const team of battle.teams) for (const fighter of team.fighters) {
    fighter.effects = fighter.effects.filter((effect) => --effect.roundsLeft > 0);
    if (fighter.wardUsedRound !== battle.round) fighter.wardUsedRound = -1;
  }
}
function chooseInitialActive(team: Team): void {
  const best = team.fighters.slice().sort((a, b) => scoreFighter(b) - scoreFighter(a) || a.instanceId.localeCompare(b.instanceId))[0];
  team.activeId = best.instanceId;
}
function chooseControlCharacters(rng: () => number): string[] {
  const ids = catalog.characters.map((entry) => entry.id);
  for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
  return ids.slice(0, 3);
}
function chooseCards(deck: Card[], rng: () => number): Card[] {
  const cards = deck.slice();
  for (let i = cards.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [cards[i], cards[j]] = [cards[j], cards[i]]; }
  return cards.slice(0, 3);
}
function teamFromCards(cards: Card[], side: number): Team { return makeTeam(cards.map((card) => card.characterId), cards, side); }

function simulateOne(mode: Mode, rng: () => number, deckA?: Card[], deckB?: Card[], metrics = emptyMetrics(), temperament = 1, abilitiesUsedThisBattle = new Set<string>()): { winner: 0 | 1 | "draw"; rounds: number; teams: [Team, Team] } {
  let teams: [Team, Team];
  if (mode === "control") {
    teams = [makeTeam(chooseControlCharacters(rng), [null, null, null], 0), makeTeam(chooseControlCharacters(rng), [null, null, null], 1)];
  } else {
    if (!deckA || !deckB) throw new Error("Card mode requires two legal test decks");
    teams = [teamFromCards(chooseCards(deckA, rng), 0), teamFromCards(chooseCards(deckB, rng), 1)];
  }
  chooseInitialActive(teams[0]); chooseInitialActive(teams[1]);
  const battle: Battle = { teams, round: 1, ended: false, winner: null };
  for (let round = 1; round <= 30; round++) {
    battle.round = round;
    for (const team of teams) promote(team, rng);
    if (!alive(teams[0]).length || !alive(teams[1]).length) break;
    const speeds = [totalStat(activeFighter(teams[0]), "speed"), totalStat(activeFighter(teams[1]), "speed")];
    const first = chooseFirstBySpeed(speeds[0], speeds[1], rng);
    takeTurn(battle, first, round, rng, metrics, temperament, abilitiesUsedThisBattle);
    if (alive(teams[0]).length && alive(teams[1]).length) takeTurn(battle, 1 - first, round, rng, metrics, temperament, abilitiesUsedThisBattle);
    removeExpiredEffects(battle);
    if (!alive(teams[0]).length || !alive(teams[1]).length) break;
  }
  const hp = teams.map((team) => team.fighters.reduce((sum, fighter) => sum + fighter.hp, 0));
  const winner: 0 | 1 | "draw" = !alive(teams[0]).length && !alive(teams[1]).length ? "draw"
    : !alive(teams[0]).length ? 1 : !alive(teams[1]).length ? 0 : hp[0] === hp[1] ? "draw" : hp[0] > hp[1] ? 0 : 1;
  for (let side = 0; side < 2; side++) {
    const combination = teams[side].fighters.map((fighter) => fighter.cardId ?? fighter.characterId).sort().join("+");
    const combo = metrics.combinations[combination] ??= { appearances: 0, wins: 0 };
    combo.appearances++;
    if (winner === side) combo.wins++;
    for (const fighter of teams[side].fighters) {
      const character = charMetric(metrics, fighter.characterId);
      character.appearances++;
      if (fighter.alive) character.survivors++;
      if (winner === side) character.wins++;
      if (fighter.cardId) {
        const card = cardMetric(metrics, fighter.cardId);
        card.appearances++;
        if (winner === side) card.wins++;
      }
    }
  }
  return { winner, rounds: battle.round, teams };
}

export function simulate(options: { mode: Mode; battles: number; seed: number | string; temperament?: number; decks?: Card[][] }): SimulationResult {
  if (!Number.isInteger(options.battles) || options.battles < 1) throw new RangeError("battles must be a positive integer");
  const rng = createRng(options.seed);
  const metrics = emptyMetrics();
  const wins: [number, number] = [0, 0];
  let draws = 0;
  let roundsTotal = 0;
  const recentOutcomes: SimulationResult["recentOutcomes"] = [];
  const decks = options.decks ?? makeTestDecks();
  for (let i = 0; i < options.battles; i++) {
    let result: ReturnType<typeof simulateOne>;
    if (options.mode === "cards") {
      const a = decks[Math.floor(rng() * decks.length)];
      const b = decks[Math.floor(rng() * decks.length)];
      const abilitiesUsedThisBattle = new Set<string>();
      result = simulateOne("cards", rng, a, b, metrics, options.temperament ?? 1, abilitiesUsedThisBattle);
      for (const cardId of abilitiesUsedThisBattle) cardMetric(metrics, cardId).battlesUsed++;
    } else result = simulateOne("control", rng, undefined, undefined, metrics, options.temperament ?? 1);
    if (result.winner === "draw") draws++; else wins[result.winner]++;
    roundsTotal += result.rounds;
    if (recentOutcomes.length < 20) recentOutcomes.push({ winner: result.winner, rounds: result.rounds });
  }
  const actions = metrics.actions;
  const avgActionsPerBattle: ActionAverages = {
    attack: actions.attack / options.battles,
    ability: actions.ability / options.battles,
    defend: actions.defend / options.battles,
    switch: actions.switch / options.battles,
    damagingAttack: actions.damagingAttack / options.battles,
    damagingAbility: actions.damagingAbility / options.battles,
    damagingAction: (actions.damagingAttack + actions.damagingAbility) / options.battles,
    damage: actions.damage / options.battles,
  };
  return { seed: options.seed, mode: options.mode, battles: options.battles, wins, draws, avgRounds: roundsTotal / options.battles, avgActionsPerBattle, metrics, recentOutcomes };
}

export function applyAbilityForTest(cardId: string, source: Fighter, target: Fighter, rng = () => 0.99): void {
  const teamA: Team = { fighters: [source], activeId: source.instanceId, consecutivePasses: 0 };
  const teamB: Team = { fighters: [target], activeId: target.instanceId, consecutivePasses: 0 };
  const battle: Battle = { teams: [teamA, teamB], round: 1, ended: false, winner: null };
  applySteps(source, { rng, metrics: emptyMetrics(), round: 1, teamIndex: 0, enemyIndex: 1, battle, targetEnemyId: target.instanceId }, abilityRegistry[cardId].steps);
}

export function applyAbilityToTeamsForTest(cardId: string, source: Fighter, own: Fighter[], enemy: Fighter[], rng = () => 0.99, round = 1): void {
  const teamA: Team = { fighters: own, activeId: source.instanceId, consecutivePasses: 0 };
  const teamB: Team = { fighters: enemy, activeId: enemy[0].instanceId, consecutivePasses: 0 };
  const battle: Battle = { teams: [teamA, teamB], round, ended: false, winner: null };
  applySteps(source, { rng, metrics: emptyMetrics(), round, teamIndex: 0, enemyIndex: 1, battle, targetEnemyId: teamB.activeId }, abilityRegistry[cardId].steps);
}

export function tickEffectsForTest(battle: Battle): void { removeExpiredEffects(battle); }
export function finishTurnForTest(team: Team, round: number): void { finishOwnTurn(team, round, emptyMetrics()); }
export function testTeam(fighters: Fighter[]): Team { return { fighters, activeId: fighters[0].instanceId, consecutivePasses: 0 }; }
export function cooldownReadyRound(castRound: number, cooldown: number): number { return castRound + cooldown + 1; }
export function applyEffectForTest(target: Fighter, source: Fighter, key: string, statName: StatName | "ward" | "regen", value: number, duration: number): void {
  applyEffect(target, source, key, statName, value, duration);
}

export function testFighter(characterId: string, cardId: string | null = null): Fighter {
  const card = cardId ? catalog.cards.find((entry) => entry.id === cardId) ?? null : null;
  return makeFighter(characterId, `test-${characterId}-${cardId ?? "base"}`, card);
}

export function auditCatalogAbilities(): string[] {
  const errors: string[] = [];
  for (const card of catalog.cards) {
    const def = abilityRegistry[card.id];
    if (!def) { errors.push(`${card.id}: no registry entry`); continue; }
    const text = card.ability.text;
    if (/оглуш|отражённ|отражен|контратак/i.test(text)) errors.push(`${card.id}: ability requests a mechanic not present in the approved simulator model`);
    if (/лечени[ея]/i.test(text) && !containsStep(def.steps, "heal") && !containsStep(def.steps, "regen")) errors.push(`${card.id}: text contains healing but registry does not`);
    if (/прямого урона/i.test(text) && !containsStrike(def.steps, "direct")) errors.push(`${card.id}: text contains direct damage but registry does not`);
    if (/фиксированного урона/i.test(text) && !containsStrike(def.steps, "fixed")) errors.push(`${card.id}: text contains fixed damage but registry does not`);
    if (/обычные атаки/i.test(text) && !containsStrike(def.steps, "normal")) errors.push(`${card.id}: text contains ordinary attacks but registry does not`);
  }
  return errors;
}
function containsStep(steps: Step[], type: Step["type"]): boolean { return steps.some((step) => step.type === type || (step.type === "random" && step.options.some((option) => containsStep(option, type)))); }
function containsStrike(steps: Step[], kind: DamageKind): boolean { return steps.some((step) => (step.type === "strike" && step.kind === kind) || (step.type === "random" && step.options.some((option) => containsStrike(option, kind)))); }

