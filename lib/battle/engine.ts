/**
 * Боевой движок «ЧленПипенск» v3 (перенос из tools/battle-sim-v3).
 *
 * Алгоритм и утверждённые правила не изменены: перенос выполнен копированием,
 * изменены только пути импортов (../lib/battle) и идентификаторы карт — теперь
 * это реальные карты каталога C001…C080, а не синтетические "v3:<персонаж>:<редкость>".
 *
 * Бой идёт раундами: каждая живая карта действует один раз за раунд,
 * порядок задаёт инициатива (скорость + небольшой разброс).
 *
 * Все случайные решения выполняются внутри движка на сервере: клиент получает
 * только результат хода и не может повлиять на броски.
 */
import {
  CARD_BY_ID,
  CHARACTER_BY_ID,
  EFFECTS,
  ROLES,
  RULES,
  type Ability,
  type CardDef,
  type EffectId,
  type Role,
  type Step,
} from "./config";

export type Rng = () => number;

export function createRng(seed: number | string): Rng {
  let state = typeof seed === "number" ? seed >>> 0 : hashSeed(seed);
  if (state === 0) state = 0x9e3779b9;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashSeed(seed: string): number {
  let hash = 2166136261;
  for (let index = 0; index < seed.length; index++) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/** Стратегия игрока: влияет на веса полезности при выборе действия. */
export type PolicyName = "balanced" | "aggressive" | "support" | "control" | "random" | "planner" | "resource";

/** Модель оплаты способностей: перезарядка, личная энергия или очки команды. */
export type ResourceMode = "cooldown" | "energy" | "points";

export const POLICIES: Record<PolicyName, Record<"damage" | "heal" | "shield" | "buff" | "debuff" | "cleanse" | "dispel", number>> = {
  balanced: { damage: 1, heal: 1, shield: 1, buff: 1, debuff: 1, cleanse: 1, dispel: 1 },
  aggressive: { damage: 1.7, heal: 0.5, shield: 0.5, buff: 0.6, debuff: 0.6, cleanse: 0.5, dispel: 0.8 },
  support: { damage: 0.7, heal: 1.8, shield: 1.6, buff: 1.3, debuff: 0.7, cleanse: 1.6, dispel: 0.8 },
  control: { damage: 0.8, heal: 0.8, shield: 0.8, buff: 0.8, debuff: 1.9, cleanse: 1, dispel: 1.6 },
  random: { damage: 1, heal: 1, shield: 1, buff: 1, debuff: 1, cleanse: 1, dispel: 1 },
  // planner ходит через поиск на два хода вперёд, веса нужны только для оценок внутри поиска.
  planner: { damage: 1, heal: 1, shield: 1, buff: 1, debuff: 1, cleanse: 1, dispel: 1 },
  // resource — тот же взгляд на полезность, но с ценой ресурса в решении.
  resource: { damage: 1, heal: 1, shield: 1, buff: 1, debuff: 1, cleanse: 1, dispel: 1 },
};

export type Effect = { id: EffectId; turns: number; appliedRound: number };

export type FighterStats = {
  turns: number;
  basicUses: number;
  specialUses: number;
  skipped: number;
  damageDealt: number;
  damageTaken: number;
  healingDone: number;
  shieldGiven: number;
  kills: number;
  deaths: number;
  effectsApplied: number;
  cleanses: number;
  dispels: number;
  /** Ходы, где способность была доступна и сравнивалась с базовой атакой. */
  specialOffers: number;
  /** Из них — где разница в полезности ≤ 10 %: настоящее решение, а не очевидный выбор. */
  closeCalls: number;
};

export type Fighter = {
  uid: string;
  side: 0 | 1;
  characterId: string;
  cardId: string;
  name: string;
  role: Role;
  maxHp: number;
  hp: number;
  shield: number;
  attack: number;
  defense: number;
  speed: number;
  alive: boolean;
  cooldown: number;
  effects: Effect[];
  nextRoundSpeed: number;
  /** Шкала хода для модели «индивидуальная инициатива» (meter). В раундной модели не используется. */
  meter: number;
  /** Личная энергия карты (режим "energy"). */
  energy: number;
  basic: Ability;
  special: Ability;
  stats: FighterStats;
  policy: PolicyName;
};

export type CardSpec = { characterId: string; cardId: string };

type Battle = {
  rng: Rng;
  teams: [Fighter[], Fighter[]];
  round: number;
  actions: number;
  winner: 0 | 1 | "draw" | null;
  endedBy: "wipe" | "cap" | null;
  deaths: number;
  firstDeathRound: number | null;
  maxHit: number;
  /** Экспериментальные правила выбора цели по сторонам. */
  targetRules?: [TargetRule, TargetRule];
  /** Модель оплаты способностей. */
  resourceMode: ResourceMode;
  /** Общие тактические очки команд (режим "points"). */
  points: [number, number];
  /** Кто потерял первую карту — для проверки преимущества первого удара. */
  firstDeathSide: 0 | 1 | null;
  /** Сколько ресурса утекло в потолок: показатель «запасания». */
  resourceWasted: [number, number];
};

export type TargetRule = "policy" | "weakestHp" | "strongestAttack" | "random";

const emptyStats = (): FighterStats => ({
  turns: 0,
  basicUses: 0,
  specialUses: 0,
  skipped: 0,
  damageDealt: 0,
  damageTaken: 0,
  healingDone: 0,
  shieldGiven: 0,
  kills: 0,
  deaths: 0,
  effectsApplied: 0,
  cleanses: 0,
  dispels: 0,
  specialOffers: 0,
  closeCalls: 0,
});

/**
 * Правила команды:
 * 1. один персонаж — одна карта, независимо от редкости;
 * 2. не больше двух карт одной роли.
 */
export function assertUniqueCharacters(team: CardSpec[]): void {
  if (team.length !== RULES.teamSize) {
    throw new Error(`В команде ${team.length} карт, нужно ${RULES.teamSize}`);
  }
  const seen: Record<string, number> = {};
  const roles: Record<string, number> = {};
  for (const spec of team) {
    const copies = (seen[spec.characterId] ?? 0) + 1;
    if (copies > (RULES.allowDuplicates ? 2 : 1)) {
      throw new Error(`Персонаж ${spec.characterId} уже есть в команде: одна карта на персонажа`);
    }
    seen[spec.characterId] = copies;
    const role = CHARACTER_BY_ID[spec.characterId].role;
    roles[role] = (roles[role] ?? 0) + 1;
    if (roles[role] > RULES.maxPerRole) {
      throw new Error(`В команде больше ${RULES.maxPerRole} карт роли ${role}`);
    }
  }
}

export function makeFighter(spec: CardSpec, side: 0 | 1, uid: string, policy: PolicyName): Fighter {
  const character = CHARACTER_BY_ID[spec.characterId];
  const card: CardDef | undefined = CARD_BY_ID[spec.cardId];
  if (!character) throw new Error(`Unknown character ${spec.characterId}`);
  if (!card) throw new Error(`Unknown card ${spec.cardId}`);
  if (card.characterId !== spec.characterId) throw new Error(`Card ${card.id} does not belong to ${spec.characterId}`);
  const basic: Ability = {
    cardId: `basic:${character.id}`,
    name: character.basicName,
    rarity: "basic",
    cooldown: 0,
    steps: character.basicSteps,
    text: "Базовая атака.",
  };
  return {
    uid,
    side,
    characterId: character.id,
    cardId: card.id,
    name: character.name,
    role: character.role,
    maxHp: character.hp,
    hp: character.hp,
    shield: character.role === "guardian" ? Math.round(character.hp * RULES.guardianShield) : 0,
    attack: character.attack,
    defense: character.defense,
    speed: character.speed,
    alive: true,
    cooldown: 0,
    effects: [],
    nextRoundSpeed: 1,
    meter: 0,
    energy: RULES.resource.energyStart,
    basic,
    special: card.ability,
    stats: emptyStats(),
    policy,
  };
}

function hasEffect(fighter: Fighter, id: EffectId): boolean {
  return fighter.effects.some((effect) => effect.id === id);
}

function effectStat(fighter: Fighter, stat: "atk" | "def" | "spd"): number {
  let multiplier = 1;
  for (const effect of fighter.effects) {
    const value = EFFECTS[effect.id][stat];
    if (value) multiplier *= value;
  }
  return multiplier;
}

export function effectiveAttack(fighter: Fighter): number {
  return fighter.attack * effectStat(fighter, "atk");
}
export function effectiveDefense(fighter: Fighter): number {
  return fighter.defense * effectStat(fighter, "def");
}
export function effectiveSpeed(fighter: Fighter): number {
  return fighter.speed * effectStat(fighter, "spd") * fighter.nextRoundSpeed;
}

function aliveAllies(battle: Battle, fighter: Fighter): Fighter[] {
  return battle.teams[fighter.side].filter((unit) => unit.alive);
}
function aliveEnemies(battle: Battle, fighter: Fighter): Fighter[] {
  return battle.teams[fighter.side === 0 ? 1 : 0].filter((unit) => unit.alive);
}

export function legalTargets(battle: Battle, fighter: Fighter, ignoreTaunt: boolean): Fighter[] {
  const enemies = aliveEnemies(battle, fighter);
  if (ignoreTaunt) return enemies;
  const taunting = enemies.filter((enemy) => hasEffect(enemy, "taunt"));
  return taunting.length > 0 ? taunting : enemies;
}

function lowestHpAlly(battle: Battle, fighter: Fighter): Fighter | undefined {
  return aliveAllies(battle, fighter)
    .slice()
    .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp || a.hp - b.hp)[0];
}

function bestAllyFor(fighter: Fighter, battle: Battle, effect?: EffectId): Fighter | undefined {
  const allies = aliveAllies(battle, fighter).filter((ally) => !effect || !hasEffect(ally, effect));
  const pool = allies.length > 0 ? allies : aliveAllies(battle, fighter);
  return pool.slice().sort((a, b) => effectiveAttack(b) - effectiveAttack(a) || b.hp - a.hp)[0];
}

function escalationMultiplier(round: number): number {
  const early = RULES.escalationPerRound * Math.min(round - RULES.escalationStartRound + 1, RULES.escalationLateRound - RULES.escalationStartRound);
  const late = RULES.escalationLatePerRound * Math.max(0, round - RULES.escalationLateRound + 1);
  return 1 + Math.max(0, early) + late;
}

function healMultiplier(round: number): number {
  const decay = Math.max(0, round - RULES.healDecayStartRound + 1) * RULES.healDecayPerRound;
  return Math.max(RULES.healDecayFloor, 1 - decay);
}

function addEffect(battle: Battle, actor: Fighter | null, target: Fighter, id: EffectId, turns: number): void {
  if (!target.alive) return;
  const duration = turns;
  const existing = target.effects.find((effect) => effect.id === id);
  if (existing) {
    existing.turns = Math.max(existing.turns, duration);
    existing.appliedRound = battle.round;
  } else {
    target.effects.push({ id, turns: duration, appliedRound: battle.round });
  }
  // Скорость даёт не только очередь, но и темп: ускоренная карта быстрее
  // восстанавливает способность, замедленная — медленнее.
  if (battle.resourceMode === "cooldown") {
    if (id === "speedUp") target.cooldown = Math.max(0, target.cooldown - 1);
    if (id === "speedDown") target.cooldown = Math.min(9, target.cooldown + 1);
  } else if (battle.resourceMode === "energy") {
    if (id === "speedUp") target.energy = Math.min(RULES.resource.energyCap, target.energy + RULES.resource.speedUpBonus);
    if (id === "speedDown") target.energy = Math.max(0, target.energy - RULES.resource.speedUpBonus);
  } else if (battle.resourceMode === "points") {
    const side = target.side;
    if (id === "speedUp") battle.points[side] = Math.min(RULES.resource.pointsCap, battle.points[side] + RULES.resource.speedUpBonus);
    if (id === "speedDown") battle.points[side] = Math.max(0, battle.points[side] - RULES.resource.speedUpBonus);
  }
  if (actor) actor.stats.effectsApplied += 1;
}

function addShield(battle: Battle, actor: Fighter | null, target: Fighter, pct: number): void {
  if (!target.alive) return;
  const amount = Math.round(target.maxHp * pct);
  const cap = Math.round(target.maxHp * RULES.shieldCap);
  const next = Math.min(cap, target.shield + amount);
  if (actor) actor.stats.shieldGiven += next - target.shield;
  target.shield = next;
}

function healTarget(battle: Battle, actor: Fighter | null, target: Fighter, pct: number): void {
  if (!target.alive || hasEffect(target, "healBlock")) return;
  const amount = Math.min(Math.round(target.maxHp * pct * healMultiplier(battle.round)), target.maxHp - target.hp);
  if (amount <= 0) return;
  target.hp += amount;
  if (actor) actor.stats.healingDone += amount;
  if (actor && actor.role === "seer" && actor.uid !== target.uid) target.nextRoundSpeed = Math.max(target.nextRoundSpeed, 1 + RULES.seerInitiativeBonus);
}

function applyDamage(battle: Battle, source: Fighter | null, target: Fighter, amount: number): void {
  if (!target.alive || amount <= 0) return;
  let remaining = amount;
  if (target.shield > 0) {
    const absorbed = Math.min(target.shield, remaining);
    target.shield -= absorbed;
    remaining -= absorbed;
  }
  const dealt = Math.min(target.hp, remaining);
  if (dealt > 0) target.hp -= dealt;
  target.stats.damageTaken += amount;
  if (source) source.stats.damageDealt += amount;
  battle.maxHit = Math.max(battle.maxHit, amount);
  if (target.hp <= 0) {
    target.hp = 0;
    target.alive = false;
    target.stats.deaths = 1;
    battle.deaths += 1;
    if (battle.firstDeathRound === null) {
      battle.firstDeathRound = battle.round;
      battle.firstDeathSide = target.side;
    }
    if (source) source.stats.kills += 1;
  }
}

function resolveHit(
  battle: Battle,
  actor: Fighter,
  target: Fighter,
  mult: number,
  direct: boolean,
  singleTarget: boolean,
): number {
  if (!target.alive) return 0;
  let damage = effectiveAttack(actor) * mult;
  if (!direct) damage *= RULES.armorConstant / (RULES.armorConstant + effectiveDefense(target));
  if (actor.role === "striker" && target.hp / target.maxHp <= RULES.executeThreshold) damage *= 1 + RULES.executeBonus;
  if (!direct && battle.rng() < RULES.critChance) damage *= RULES.critMultiplier;
  damage *= escalationMultiplier(battle.round);
  const rounded = Math.max(1, Math.round(damage));
  applyDamage(battle, actor, target, rounded);
  if (singleTarget && target.alive && hasEffect(target, "retribution") && actor.alive) {
    resolveHit(battle, target, actor, RULES.retributionMult, false, false);
  }
  return rounded;
}

function removeEffects(target: Fighter, kind: "buff" | "debuff", count: number): number {
  const removable = target.effects.filter((effect) => EFFECTS[effect.id].kind === kind);
  const removed = removable.slice(0, count).map((effect) => effect.id);
  target.effects = target.effects.filter((effect) => !removed.includes(effect.id));
  return removed.length;
}

function stepTargets(
  battle: Battle,
  actor: Fighter,
  step: Extract<Step, { t: "effect" | "heal" | "shield" | "damage" | "cleanse" }>,
): Fighter[] {
  switch (step.target) {
    case "self":
      return [actor];
    case "allAllies":
      return aliveAllies(battle, actor);
    case "ally":
    case "lowestAlly": {
      const ally = lowestHpAlly(battle, actor);
      return ally ? [ally] : [];
    }
    case "allEnemies":
      return aliveEnemies(battle, actor);
    case "enemy":
      return legalTargets(battle, actor, true).slice(0, 1);
  }
}

function applySteps(battle: Battle, actor: Fighter, steps: Step[], target: Fighter | undefined, special: boolean): void {
  for (const step of steps) {
    if (battle.winner !== null) return;
    if (step.t === "chance") {
      const option = step.options[Math.floor(battle.rng() * step.options.length)];
      applySteps(battle, actor, option, target, special);
      continue;
    }
    if (step.t === "damage") {
      const targets = step.target === "allEnemies"
        ? aliveEnemies(battle, actor)
        : (() => {
            const legal = legalTargets(battle, actor, special);
            const chosen = target && legal.some((unit) => unit.uid === target.uid) ? target : legal[0];
            return chosen ? [chosen] : [];
          })();
      for (const enemy of targets) {
        for (let index = 0; index < step.hits; index++) {
          if (!enemy.alive) break;
          resolveHit(battle, actor, enemy, step.mult, step.direct ?? false, step.target === "enemy");
        }
      }
      continue;
    }
    if (step.t === "dispel") {
      const legal = legalTargets(battle, actor, true);
      const chosen = target && legal.some((unit) => unit.uid === target.uid) ? target : legal[0];
      if (chosen) {
        const removed = removeEffects(chosen, "buff", step.count);
        actor.stats.dispels += removed;
      }
      continue;
    }
    if (step.t === "cleanse") {
      const targets = step.target === "allAllies" ? aliveAllies(battle, actor) : target && target.alive ? [target] : aliveAllies(battle, actor);
      for (const ally of targets) actor.stats.cleanses += removeEffects(ally, "debuff", step.count);
      continue;
    }
    // Шаги с целью-картой: урон уже обработан, остались heal/shield/effect.
    const targets = stepTargets(battle, actor, step);
    if (step.t === "heal") {
      for (const ally of targets) healTarget(battle, actor, ally, step.pct);
    } else if (step.t === "shield") {
      for (const ally of targets) addShield(battle, actor, ally, step.pct);
    } else if (step.t === "effect") {
      for (const unit of targets) {
        addEffect(battle, actor, unit, step.effect, step.turns);
        if (actor.role === "seer" && EFFECTS[step.effect].kind === "buff" && unit.uid !== actor.uid) {
          unit.nextRoundSpeed = Math.max(unit.nextRoundSpeed, 1 + RULES.seerInitiativeBonus);
        }
      }
    }
  }
}

/* ------------------------------------------------------------------ */
/* Оценка действий ИИ                                                  */
/* ------------------------------------------------------------------ */

type Weights = (typeof POLICIES)[PolicyName];

function estimateDamage(actor: Fighter, target: Fighter, mult: number, direct: boolean): number {
  let damage = effectiveAttack(actor) * mult;
  if (!direct) damage *= RULES.armorConstant / (RULES.armorConstant + effectiveDefense(target));
  if (actor.role === "striker" && target.hp / target.maxHp <= RULES.executeThreshold) damage *= 1 + RULES.executeBonus;
  return damage;
}

const EFFECT_VALUE: Record<EffectId, number> = {
  attackUp: 60,
  defenseUp: 55,
  speedUp: 35,
  taunt: 45,
  retribution: 50,
  hot: 30,
  attackDown: 55,
  defenseDown: 45,
  speedDown: 25,
  stun: 130,
  abilityBlock: 75,
  healBlock: 45,
  dot: 40,
};

function stepUtility(battle: Battle, actor: Fighter, step: Step, target: Fighter | undefined, weights: Weights): number {
  switch (step.t) {
    case "damage": {
      const legal = step.target === "allEnemies" ? aliveEnemies(battle, actor) : (() => {
        const targets = legalTargets(battle, actor, true);
        const chosen = target && targets.some((unit) => unit.uid === target.uid) ? target : targets[0];
        return chosen ? [chosen] : [];
      })();
      let total = 0;
      for (const enemy of legal) {
        const perHit = estimateDamage(actor, enemy, step.mult, step.direct ?? false);
        const totalDamage = perHit * step.hits * (1 + RULES.critChance * (RULES.critMultiplier - 1));
        const effective = Math.min(totalDamage, enemy.hp + enemy.shield);
        const kill = totalDamage >= enemy.hp + enemy.shield ? 1.8 : 1;
        total += effective * kill;
      }
      return total * weights.damage;
    }
    case "heal": {
      const targets = stepTargets(battle, actor, step);
      let total = 0;
      for (const ally of targets) {
        if (hasEffect(ally, "healBlock")) continue;
        total += Math.min(ally.maxHp * step.pct * healMultiplier(battle.round), ally.maxHp - ally.hp) * weights.heal;
      }
      return total;
    }
    case "shield": {
      const targets = stepTargets(battle, actor, step);
      let total = 0;
      for (const ally of targets) {
        const room = Math.round(ally.maxHp * RULES.shieldCap) - ally.shield;
        total += Math.max(0, Math.min(room, ally.maxHp * step.pct)) * weights.shield;
      }
      return total;
    }
    case "effect": {
      const targets = stepTargets(battle, actor, step);
      const effect = EFFECTS[step.effect];
      const value = EFFECT_VALUE[step.effect] * Math.min(step.turns, 3) * (effect.kind === "buff" ? weights.buff : weights.debuff);
      let total = 0;
      for (const unit of targets) {
        if (hasEffect(unit, step.effect)) total += value * 0.25;
        else if (step.effect === "stun" && unit.role === "guardian") total += value * 1.1;
        else total += value;
      }
      return total;
    }
    case "cleanse": {
      const targets = step.target === "allAllies" ? aliveAllies(battle, actor) : target ? [target] : aliveAllies(battle, actor);
      let total = 0;
      for (const ally of targets) {
        const debuffs = ally.effects.filter((effect) => EFFECTS[effect.id].kind === "debuff").length;
        total += Math.min(debuffs, step.count) * 70 * weights.cleanse;
      }
      return total;
    }
    case "dispel": {
      const legal = legalTargets(battle, actor, true);
      const chosen = target && legal.some((unit) => unit.uid === target.uid) ? target : legal[0];
      if (!chosen) return 0;
      const buffs = chosen.effects.filter((effect) => EFFECTS[effect.id].kind === "buff").length;
      return Math.min(buffs, step.count) * 60 * weights.dispel;
    }
    case "chance":
      return step.options.reduce((sum, option) => sum + stepsUtility(battle, actor, option, target, weights), 0) / step.options.length;
  }
}

function stepsUtility(battle: Battle, actor: Fighter, steps: Step[], target: Fighter | undefined, weights: Weights): number {
  return steps.reduce((sum, step) => sum + stepUtility(battle, actor, step, target, weights), 0);
}

export type Decision = { ability: Ability; special: boolean; target?: Fighter };

export function chooseTarget(battle: Battle, actor: Fighter, ignoreTaunt: boolean, policy: PolicyName): Fighter | undefined {
  const enemies = legalTargets(battle, actor, ignoreTaunt);
  if (enemies.length === 0) return undefined;
  const rule = battle.targetRules?.[actor.side] ?? RULES.targetRule;
  if (rule !== "policy") {
    if (rule === "random") return enemies[Math.floor(battle.rng() * enemies.length)];
    if (rule === "weakestHp") return enemies.slice().sort((a, b) => a.hp - b.hp)[0];
    if (rule === "strongestAttack") {
      return enemies.slice().sort((a, b) => effectiveAttack(b) - effectiveAttack(a))[0];
    }
  }
  if (policy === "random") return enemies[Math.floor(battle.rng() * enemies.length)];
  if (policy === "control") {
    // Контроль бьёт по самой опасной цели, а не по самой раненой.
    return enemies.slice().sort((a, b) => effectiveAttack(b) - effectiveAttack(a) || a.hp - b.hp)[0];
  }
  if (policy === "aggressive") {
    // Агрессия добивает того, у кого меньше всего HP: быстрее снимает карту.
    return enemies.slice().sort((a, b) => a.hp - b.hp || a.hp / a.maxHp - b.hp / b.maxHp)[0];
  }
  // Остальные стратегии бьют самую раненую цель по доле HP.
  return enemies.slice().sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp || a.hp - b.hp)[0];
}

/**
 * Хук для анализа решений: если включён, движок сообщает о каждом выборе
 * «базовая атака или способность» вместе с оценками. Влияния на бой нет.
 */
export type DecisionSample = {
  characterId: string;
  cardId: string;
  round: number;
  hpShare: number;
  basicUtility: number;
  specialUtility: number;
  categories: Record<string, number>;
  /** Полезность способности по каждому доступному врагу: видно, насколько важен выбор цели. */
  targetOptions?: Array<{ uid: string; name: string; utility: number }>;
  /** Сколько ресурса было у карты/команды в момент решения. */
  resource?: number;
  /** Цена способности в этих же единицах. */
  cost?: number;
  /** Сторона, принимавшая решение. */
  side?: 0 | 1;
  /** Цель выбранного действия: имя и доля здоровья. */
  targetName?: string;
  targetHpShare?: number;
  chosenSpecial: boolean;
};

let decisionRecorder: ((sample: DecisionSample) => void) | null = null;

/** Хук для анализа «глубины» решений планера: насколько варианты отличаются по оценке. */
export type PlannerSample = {
  characterId: string;
  cardId: string;
  candidates: number;
  bestScore: number;
  secondScore: number;
  teamHp: number;
};

let plannerRecorder: ((sample: PlannerSample) => void) | null = null;

export function setPlannerRecorder(recorder: ((sample: PlannerSample) => void) | null): void {
  plannerRecorder = recorder;
}

export function setDecisionRecorder(recorder: ((sample: DecisionSample) => void) | null): void {
  decisionRecorder = recorder;
}

function categoryUtilities(battle: Battle, actor: Fighter, steps: Step[], target: Fighter | undefined, weights: Weights): Record<string, number> {
  const result: Record<string, number> = {};
  for (const step of steps) {
    if (step.t === "chance") {
      const options = step.options.map((option) => categoryUtilities(battle, actor, option, target, weights));
      const keys = new Set(options.flatMap((option) => Object.keys(option)));
      for (const key of keys) {
        const average = options.reduce((sum, option) => sum + (option[key] ?? 0), 0) / options.length;
        result[key] = (result[key] ?? 0) + average;
      }
      continue;
    }
    const value = stepUtility(battle, actor, step, target, weights);
    result[step.t] = (result[step.t] ?? 0) + value;
  }
  return result;
}

/**
 * Разбор вариантов хода для анализа и интерактивных сценариев:
 * что можно сделать, сколько это стоит и как это оценивает базовый ИИ.
 */
export type OptionPreview = {
  kind: "basic" | "special";
  ability: string;
  target: string | null;
  targetHp: number | null;
  targetMaxHp: number | null;
  utility: number;
  cost: number;
  affordable: boolean;
};

export function evaluateOptions(battle: Battle, actor: Fighter): OptionPreview[] {
  const weights = POLICIES.balanced;
  const options: OptionPreview[] = [];
  const affordable = canUseSpecial(battle, actor);
  const basicTargets = legalTargets(battle, actor, false);
  const primary = chooseTarget(battle, actor, false, "balanced");
  if (primary) {
    options.push({
      kind: "basic",
      ability: actor.basic.name,
      target: primary.name,
      targetHp: primary.hp,
      targetMaxHp: primary.maxHp,
      utility: stepsUtility(battle, actor, actor.basic.steps, primary, weights),
      cost: 0,
      affordable: true,
    });
  }
  const specialTarget = chooseTarget(battle, actor, true, "balanced");
  if (specialTarget) {
    options.push({
      kind: "special",
      ability: actor.special.name,
      target: specialTarget.name,
      targetHp: specialTarget.hp,
      targetMaxHp: specialTarget.maxHp,
      utility: stepsUtility(battle, actor, actor.special.steps, specialTarget, weights),
      cost: abilityCost(actor.special),
      affordable,
    });
  }
  // Все варианты цели — чтобы было видно, насколько выбор цели вообще важен.
  for (const target of basicTargets) {
    if (target.uid === primary?.uid) continue;
    options.push({
      kind: "basic",
      ability: actor.basic.name,
      target: target.name,
      targetHp: target.hp,
      targetMaxHp: target.maxHp,
      utility: stepsUtility(battle, actor, actor.basic.steps, target, weights),
      cost: 0,
      affordable: true,
    });
  }
  return options;
}

/* ------------------------------------------------------------------ */
/* Ресурсная система: цена, накопление, доступность                    */
/* ------------------------------------------------------------------ */

/** Стоимость способности: 0 у базовой атаки, иначе по редкости карты. */
export function abilityCost(ability: Ability): number {
  if (ability.rarity === "basic") return 0;
  const table = RULES.resource.cost as Record<string, number>;
  return table[ability.rarity] ?? table.legendary;
}

/** Может ли карта применить способность в текущей модели оплаты. */
export function canUseSpecial(battle: Battle, actor: Fighter): boolean {
  if (hasEffect(actor, "abilityBlock")) return false;
  if (battle.resourceMode === "cooldown") return actor.cooldown === 0;
  const cost = abilityCost(actor.special);
  if (battle.resourceMode === "energy") return actor.energy >= cost;
  return battle.points[actor.side] >= cost;
}

/** Сколько ресурса карта/команда получит за базовую атаку. */
export function basicGain(battle: Battle): number {
  return battle.resourceMode === "energy" ? RULES.resource.energyGain : RULES.resource.pointsGain;
}

/** Текущий ресурс стороны: у «энергии» — свой у каждой карты, у «очков» — общий. */
export function sideResource(battle: Battle, side: 0 | 1): number {
  if (battle.resourceMode === "points") return battle.points[side];
  return battle.teams[side].filter((fighter) => fighter.alive).reduce((sum, fighter) => sum + fighter.energy, 0);
}

function gainResource(battle: Battle, actor: Fighter, amount = basicGain(battle)): void {
  if (battle.resourceMode === "energy") {
    const next = Math.min(RULES.resource.energyCap, actor.energy + amount);
    battle.resourceWasted[actor.side] += next - actor.energy < amount ? amount - (next - actor.energy) : 0;
    actor.energy = next;
  } else if (battle.resourceMode === "points") {
    const next = Math.min(RULES.resource.pointsCap, battle.points[actor.side] + amount);
    battle.resourceWasted[actor.side] += next - battle.points[actor.side] < amount ? amount - (next - battle.points[actor.side]) : 0;
    battle.points[actor.side] = next;
  }
}

function spendResource(battle: Battle, actor: Fighter): void {
  const cost = abilityCost(actor.special);
  if (battle.resourceMode === "energy") {
    actor.energy = Math.max(0, actor.energy - cost);
  } else if (battle.resourceMode === "points") {
    battle.points[actor.side] = Math.max(0, battle.points[actor.side] - cost);
  }
}

export function chooseAction(battle: Battle, actor: Fighter): Decision {
  if (actor.policy === "planner") return plannerDecision(battle, actor);
  if (actor.policy === "resource") return resourceDecision(battle, actor);
  const weights = POLICIES[actor.policy];
  const canSpecial = canUseSpecial(battle, actor);
  const target = chooseTarget(battle, actor, false, actor.policy);
  const basicUtility = stepsUtility(battle, actor, actor.basic.steps, target, weights);
  const basic: Decision = { ability: actor.basic, special: false, target };
  if (!canSpecial) return basic;
  if (actor.policy === "random" && battle.rng() < 0.5) {
    if (decisionRecorder) {
      decisionRecorder({
        characterId: actor.characterId,
        cardId: actor.cardId,
        round: battle.round,
        hpShare: actor.hp / actor.maxHp,
        basicUtility,
        specialUtility: stepsUtility(battle, actor, actor.special.steps, target, weights),
        categories: {},
        side: actor.side,
        targetName: target?.name,
        targetHpShare: target ? target.hp / target.maxHp : undefined,
        chosenSpecial: false,
      });
    }
    return basic;
  }
  const specialTarget = chooseTarget(battle, actor, true, actor.policy);
  const specialUtility = stepsUtility(battle, actor, actor.special.steps, specialTarget, weights);
  actor.stats.specialOffers += 1;
  const scale = Math.max(1, Math.abs(basicUtility), Math.abs(specialUtility));
  if (Math.abs(specialUtility - basicUtility) / scale <= 0.1) actor.stats.closeCalls += 1;
  const chosenSpecial = specialUtility > 0 && specialUtility >= basicUtility * 1.05;
  const shownTarget = chosenSpecial ? specialTarget : target;
  if (decisionRecorder) {
    decisionRecorder({
      characterId: actor.characterId,
      cardId: actor.cardId,
      round: battle.round,
      hpShare: actor.hp / actor.maxHp,
      basicUtility,
      specialUtility,
      categories: categoryUtilities(battle, actor, actor.special.steps, specialTarget, weights),
      targetOptions: legalTargets(battle, actor, true).map((enemy) => ({
        uid: enemy.uid,
        name: enemy.name,
        utility: stepsUtility(battle, actor, actor.special.steps, enemy, weights),
      })),
      resource: battle.resourceMode === "cooldown" ? undefined : battle.resourceMode === "points" ? battle.points[actor.side] : actor.energy,
      cost: battle.resourceMode === "cooldown" ? undefined : abilityCost(actor.special),
      side: actor.side,
      targetName: shownTarget?.name,
      targetHpShare: shownTarget ? shownTarget.hp / shownTarget.maxHp : undefined,
      chosenSpecial,
    });
  }
  if (specialUtility <= 0) return basic;
  // Небольшой запас в пользу базовой атаки: способность идёт на перезарядку,
  // поэтому применяем её только при заметно большей пользе.
  if (specialUtility < basicUtility * 1.05) return basic;
  return { ability: actor.special, special: true, target: specialTarget };
}

/* ------------------------------------------------------------------ */
/* Ход и бой                                                          */
/* ------------------------------------------------------------------ */

function tickStartOfTurn(battle: Battle, actor: Fighter): void {
  if (hasEffect(actor, "dot")) applyDamage(battle, null, actor, Math.max(1, Math.round(actor.maxHp * RULES.dotPercent)));
  if (hasEffect(actor, "hot")) healTarget(battle, null, actor, RULES.hotPercent);
}

/** Начало хода: оглушение, тики кровотечения/регенерации. false — ход потрачен. */
function beginTurn(battle: Battle, actor: Fighter): boolean {
  actor.stats.turns += 1;
  if (hasEffect(actor, "stun")) {
    actor.effects = actor.effects.filter((effect) => effect.id !== "stun");
    actor.stats.skipped += 1;
    return false;
  }
  tickStartOfTurn(battle, actor);
  if (!actor.alive) {
    checkBattleEnd(battle);
    return false;
  }
  return true;
}

function resolveDecision(battle: Battle, actor: Fighter, decision: Decision): void {
  applySteps(battle, actor, decision.ability.steps, decision.target, decision.special);
  if (decision.special) {
    actor.stats.specialUses += 1;
    if (battle.resourceMode === "cooldown") actor.cooldown = decision.ability.cooldown;
    else spendResource(battle, actor);
  } else {
    actor.stats.basicUses += 1;
    if (battle.resourceMode === "cooldown") actor.cooldown = Math.max(0, actor.cooldown - 1);
    else gainResource(battle, actor);
  }
  checkBattleEnd(battle);
}

function takeTurn(battle: Battle, actor: Fighter): void {
  if (!beginTurn(battle, actor)) return;
  const decision = chooseAction(battle, actor);
  resolveDecision(battle, actor, decision);
}

function checkBattleEnd(battle: Battle): void {
  if (battle.winner !== null) return;
  const aliveA = battle.teams[0].filter((fighter) => fighter.alive).length;
  const aliveB = battle.teams[1].filter((fighter) => fighter.alive).length;
  if (aliveA === 0 && aliveB === 0) {
    battle.winner = "draw";
    battle.endedBy = "wipe";
  } else if (aliveA === 0) {
    battle.winner = 1;
    battle.endedBy = "wipe";
  } else if (aliveB === 0) {
    battle.winner = 0;
    battle.endedBy = "wipe";
  }
}

function endOfRound(battle: Battle): void {
  for (const fighter of [...battle.teams[0], ...battle.teams[1]]) {
    if (!fighter.alive) continue;
    fighter.effects = fighter.effects
      .map((effect) => (effect.appliedRound < battle.round ? { ...effect, turns: effect.turns - 1 } : effect))
      .filter((effect) => effect.turns > 0);
  }
}

function totalHp(team: Fighter[]): number {
  return team.reduce((sum, fighter) => sum + fighter.hp + fighter.shield, 0);
}

function totalMaxHp(team: Fighter[]): number {
  return team.reduce((sum, fighter) => sum + fighter.maxHp, 0);
}

export type BattleOutcome = {
  winner: 0 | 1 | "draw";
  rounds: number;
  actions: number;
  endedBy: "wipe" | "cap";
  deaths: number;
  firstDeathRound: number | null;
  maxHit: number;
  hpLeftPct: [number, number];
  firstDeathSide: 0 | 1 | null;
  resourceMode: ResourceMode;
  resourceLeft: [number, number];
  resourceWasted: [number, number];
  fighters: Array<{
    uid: string;
    side: 0 | 1;
    characterId: string;
    cardId: string;
    name: string;
    role: Role;
    hp: number;
    maxHp: number;
    alive: boolean;
    stats: FighterStats;
  }>;
};

export type SimulateBattleOptions = {
  policies?: [PolicyName, PolicyName];
  /** Модель оплаты способностей (по умолчанию — из RULES). */
  resourceMode?: ResourceMode;
  /** Экспериментальное правило выбора цели по сторонам (по умолчанию — политика). */
  targetRules?: [TargetRule, TargetRule];
  maxRounds?: number;
  /** Множитель скорости стороны: проверка влияния порядка хода. */
  speedBias?: [number, number];
};

export function createBattleState(
  teamA: CardSpec[],
  teamB: CardSpec[],
  rng: Rng,
  options: SimulateBattleOptions = {},
): Battle {
  assertUniqueCharacters(teamA);
  assertUniqueCharacters(teamB);
  const policies = options.policies ?? ["balanced", "balanced"];
  const build = (spec: CardSpec, side: 0 | 1, index: number): Fighter => {
    const fighter = makeFighter(spec, side, `${side}-${index}`, policies[side]);
    const bias = options.speedBias?.[side];
    if (bias && bias !== 1) fighter.speed = Math.round(fighter.speed * bias);
    return fighter;
  };
  return {
    rng,
    teams: [
      teamA.map((spec, index) => build(spec, 0, index)),
      teamB.map((spec, index) => build(spec, 1, index)),
    ],
    round: 0,
    actions: 0,
    winner: null,
    endedBy: null,
    deaths: 0,
    firstDeathRound: null,
    maxHit: 0,
    targetRules: options.targetRules,
    resourceMode: options.resourceMode ?? RULES.resourceMode,
    points: [RULES.resource.pointsStart, RULES.resource.pointsStart],
    firstDeathSide: null,
    resourceWasted: [0, 0],
  };
}

/** Порядок хода в раундной модели: стороны чередуются по слотам. */
function roundOrder(battle: Battle): Fighter[] {
  const noise = (): number => (battle.rng() * 2 - 1) * (RULES.initiativeJitter / 100);
  const initiative = (fighter: Fighter): number => effectiveSpeed(fighter) * (1 + noise());
  const sorted = [0, 1].map((side) =>
    battle.teams[side]
      .filter((fighter) => fighter.alive)
      .map((fighter) => ({ fighter, initiative: initiative(fighter) }))
      .sort((a, b) => b.initiative - a.initiative),
  );
  const power = [0, 1].map((side) =>
    battle.teams[side].filter((f) => f.alive).reduce((sum, f) => sum + effectiveSpeed(f), 0) * (1 + noise()),
  );
  const leader = (power[0] >= power[1] ? 0 : 1) as 0 | 1;
  const order: Fighter[] = [];
  for (let slot = 0; slot < RULES.teamSize; slot++) {
    const first = leader;
    const second = (leader === 0 ? 1 : 0) as 0 | 1;
    if (sorted[first][slot]) order.push(sorted[first][slot].fighter);
    if (sorted[second][slot]) order.push(sorted[second][slot].fighter);
  }
  return order;
}

function finishByCap(battle: Battle): void {
  const shareA = totalHp(battle.teams[0]) / totalMaxHp(battle.teams[0]);
  const shareB = totalHp(battle.teams[1]) / totalMaxHp(battle.teams[1]);
  battle.winner = shareA > shareB + 1e-9 ? 0 : shareB > shareA + 1e-9 ? 1 : "draw";
  battle.endedBy = "cap";
}

function resetRoundState(battle: Battle): void {
  endOfRound(battle);
  for (const fighter of [...battle.teams[0], ...battle.teams[1]]) fighter.nextRoundSpeed = 1;
}

function battleOutcome(battle: Battle): BattleOutcome {
  const hpPercent = (team: Fighter[]): number => Math.round((totalHp(team) / totalMaxHp(team)) * 10000) / 100;
  return {
    winner: battle.winner ?? "draw",
    rounds: battle.round,
    actions: battle.actions,
    endedBy: battle.endedBy ?? "cap",
    deaths: battle.deaths,
    firstDeathRound: battle.firstDeathRound,
    maxHit: battle.maxHit,
    hpLeftPct: [hpPercent(battle.teams[0]), hpPercent(battle.teams[1])],
    firstDeathSide: battle.firstDeathSide,
    resourceMode: battle.resourceMode,
    resourceLeft: [sideResource(battle, 0), sideResource(battle, 1)],
    resourceWasted: [battle.resourceWasted[0], battle.resourceWasted[1]],
    fighters: [...battle.teams[0], ...battle.teams[1]].map((fighter) => ({
      uid: fighter.uid,
      side: fighter.side,
      characterId: fighter.characterId,
      cardId: fighter.cardId,
      name: fighter.name,
      role: fighter.role,
      hp: fighter.hp,
      maxHp: fighter.maxHp,
      alive: fighter.alive,
      stats: { ...fighter.stats },
    })),
  };
}

export function simulateBattle(
  teamA: CardSpec[],
  teamB: CardSpec[],
  rng: Rng,
  options: SimulateBattleOptions = {},
): BattleOutcome {
  const battle = createBattleState(teamA, teamB, rng, options);
  const maxRounds = options.maxRounds ?? RULES.maxRounds;
  for (let round = 1; round <= maxRounds && battle.winner === null; round++) {
    battle.round = round;
    for (const fighter of roundOrder(battle)) {
      if (battle.winner !== null) break;
      if (!fighter.alive) continue;
      battle.actions += 1;
      takeTurn(battle, fighter);
    }
    resetRoundState(battle);
  }
  if (battle.winner === null) finishByCap(battle);
  return battleOutcome(battle);
}

/**
 * Альтернативная модель хода для сравнения: индивидуальная шкала (meter),
 * как в SWGoH. Каждая карта копит инициативу со скоростью speed, при 1000
 * действует и тратит шкалу. Быстрая карта реально получает больше ходов.
 * «Раунд» — круг, в котором каждая живая карта сходила хотя бы раз: он нужен
 * для натиска, увядания лечения и длительности эффектов.
 */
export function simulateBattleMeter(
  teamA: CardSpec[],
  teamB: CardSpec[],
  rng: Rng,
  options: SimulateBattleOptions = {},
): BattleOutcome {
  const battle = createBattleState(teamA, teamB, rng, options);
  const maxRounds = options.maxRounds ?? RULES.maxRounds;
  const acted = new Set<string>();
  battle.round = 1;
  let guard = 0;
  while (battle.winner === null && guard++ < 400) {
    const alive = [...battle.teams[0], ...battle.teams[1]].filter((fighter) => fighter.alive);
    if (alive.length === 0) break;
    let soonest: Fighter | null = null;
    let soonestTime = Number.POSITIVE_INFINITY;
    for (const fighter of alive) {
      const speed = Math.max(1, effectiveSpeed(fighter));
      const time = (1000 - fighter.meter) / speed;
      if (time < soonestTime - 1e-9) {
        soonestTime = time;
        soonest = fighter;
      }
    }
    if (!soonest) break;
    for (const fighter of alive) fighter.meter += Math.max(1, effectiveSpeed(fighter)) * soonestTime;
    soonest.meter -= 1000;
    battle.actions += 1;
    takeTurn(battle, soonest);
    acted.add(soonest.uid);
    const stillAlive = [...battle.teams[0], ...battle.teams[1]].filter((fighter) => fighter.alive);
    if (stillAlive.length > 0 && stillAlive.every((fighter) => acted.has(fighter.uid))) {
      resetRoundState(battle);
      acted.clear();
      if (battle.round >= maxRounds) break;
      battle.round += 1;
    }
  }
  if (battle.winner === null) finishByCap(battle);
  return battleOutcome(battle);
}

/* ------------------------------------------------------------------ */
/* Поиск на два хода: политика planner                                */
/* ------------------------------------------------------------------ */

/** Копия боя для просчёта вариантов. Статы/эффекты копируются, карты — общие. */
export function cloneBattle(battle: Battle): Battle {
  return {
    rng: battle.rng,
    teams: battle.teams.map((team) =>
      team.map((fighter) => ({
        ...fighter,
        effects: fighter.effects.map((effect) => ({ ...effect })),
        stats: { ...fighter.stats },
      })),
    ) as [Fighter[], Fighter[]],
    round: battle.round,
    actions: battle.actions,
    winner: battle.winner,
    endedBy: battle.endedBy,
    deaths: battle.deaths,
    firstDeathRound: battle.firstDeathRound,
    maxHit: battle.maxHit,
    targetRules: battle.targetRules,
    resourceWasted: [battle.resourceWasted[0], battle.resourceWasted[1]],
    resourceMode: battle.resourceMode,
    points: [battle.points[0], battle.points[1]],
    firstDeathSide: battle.firstDeathSide,
  };
}

function teamStrength(team: Fighter[]): number {
  return team.reduce((sum, fighter) => sum + (fighter.alive ? fighter.hp + fighter.shield : 0), 0);
}

function applyToClone(battle: Battle, actorUid: string, decision: Decision): void {
  const actor = [...battle.teams[0], ...battle.teams[1]].find((fighter) => fighter.uid === actorUid);
  if (!actor || !actor.alive) return;
  const target = decision.target
    ? [...battle.teams[0], ...battle.teams[1]].find((fighter) => fighter.uid === decision.target?.uid)
    : undefined;
  applySteps(battle, actor, decision.ability.steps, target, decision.special);
  if (battle.teams[0].every((fighter) => !fighter.alive) || battle.teams[1].every((fighter) => !fighter.alive)) {
    checkBattleEnd(battle);
  }
}

/** Оценка позиции: HP, щиты, эффекты, готовность способностей и живые карты. */
function stateScore(battle: Battle, side: 0 | 1): number {
  const ALIVE_BONUS = 600;
  const READY_BONUS = 45;
  const EFFECT_WEIGHT = 0.8;
  const evaluate = (fighter: Fighter, sign: number): number => {
    // Мёртвая карта не даёт ни HP, ни бонуса за жизнь: убийство цели поднимает
    // счёт своему убийце (у врага пропадает ALIVE_BONUS).
    if (!fighter.alive) return 0;
    let score = (fighter.hp + fighter.shield * 0.9 + ALIVE_BONUS) * sign;
    if (fighter.cooldown === 0) score += READY_BONUS * sign;
    for (const effect of fighter.effects) {
      const kind = EFFECTS[effect.id].kind;
      const value = EFFECT_VALUE[effect.id] * Math.min(effect.turns, 3) * EFFECT_WEIGHT;
      score += (kind === "buff" ? value : -value) * sign;
    }
    return score;
  };
  const mine = battle.teams[side].reduce((sum, fighter) => sum + evaluate(fighter, 1), 0);
  const theirs = battle.teams[side === 0 ? 1 : 0].reduce((sum, fighter) => sum + evaluate(fighter, -1), 0);
  // Ресурс входит в оценку позиции: накопленное — это будущая способность.
  const price = RULES.resource.pricePerPoint[battle.resourceMode] ?? 1;
  const resource = (battle.resourceMode === "cooldown" ? 0 : sideResource(battle, side) - sideResource(battle, side === 0 ? 1 : 0)) * price;
  return mine + theirs + resource;
}

/**
 * Улучшенный ИИ: тот же взгляд на полезность, но с ценой ресурса.
 * Атака выгоднее, если выигрыш способности не покрывает её стоимость
 * плюс потерянную прибавку ресурса за базовую атаку.
 */
function resourceDecision(battle: Battle, actor: Fighter): Decision {
  const weights = POLICIES.resource;
  const target = chooseTarget(battle, actor, false, "balanced");
  const basicUtility = stepsUtility(battle, actor, actor.basic.steps, target, weights);
  const basic: Decision = { ability: actor.basic, special: false, target };
  if (!canUseSpecial(battle, actor)) return basic;
  const specialTarget = chooseTarget(battle, actor, true, "balanced");
  const specialUtility = stepsUtility(battle, actor, actor.special.steps, specialTarget, weights);
  if (specialUtility <= 0) return basic;
  const price = RULES.resource.pricePerPoint[battle.resourceMode] ?? 1;
  const cost = abilityCost(actor.special);
  const missedGain = basicGain(battle);
  const extra = specialUtility - basicUtility;
  const chosenSpecial = extra > (cost + missedGain) * price;
  if (decisionRecorder) {
    decisionRecorder({
      characterId: actor.characterId,
      cardId: actor.cardId,
      round: battle.round,
      hpShare: actor.hp / actor.maxHp,
      basicUtility,
      specialUtility,
      categories: categoryUtilities(battle, actor, actor.special.steps, specialTarget, weights),
      targetOptions: legalTargets(battle, actor, true).map((enemy) => ({
        uid: enemy.uid,
        name: enemy.name,
        utility: stepsUtility(battle, actor, actor.special.steps, enemy, weights),
      })),
      resource: battle.resourceMode === "cooldown" ? undefined : battle.resourceMode === "points" ? battle.points[actor.side] : actor.energy,
      cost: battle.resourceMode === "cooldown" ? undefined : abilityCost(actor.special),
      side: actor.side,
      targetName: (chosenSpecial ? specialTarget : target)?.name,
      targetHpShare: (() => {
        const shown = chosenSpecial ? specialTarget : target;
        return shown ? shown.hp / shown.maxHp : undefined;
      })(),
      chosenSpecial,
    });
  }
  if (chosenSpecial) return { ability: actor.special, special: true, target: specialTarget };
  return basic;
}

function plannerDecision(battle: Battle, actor: Fighter): Decision {
  const canSpecial = canUseSpecial(battle, actor);
  const candidates: Decision[] = [];
  const primary = chooseTarget(battle, actor, false, "balanced");
  if (primary) candidates.push({ ability: actor.basic, special: false, target: primary });
  for (const target of legalTargets(battle, actor, false)) {
    if (target.uid !== primary?.uid) candidates.push({ ability: actor.basic, special: false, target });
  }
  if (canSpecial) {
    for (const target of legalTargets(battle, actor, true)) {
      candidates.push({ ability: actor.special, special: true, target });
    }
  }
  if (candidates.length === 0) return { ability: actor.basic, special: false, target: undefined };

  let bestScore = Number.NEGATIVE_INFINITY;
  let secondScore = Number.NEGATIVE_INFINITY;
  let best = candidates[0];
  for (const candidate of candidates) {
    const sim = cloneBattle(battle);
    sim.rng = createRng(`planner:${battle.round}:${battle.actions}:${candidate.special ? "s" : "b"}`);
    // Ответ соперника считается «разумным», а не планером: иначе бесконечная рекурсия.
    for (const fighter of [...sim.teams[0], ...sim.teams[1]]) {
      if (fighter.policy === "planner") fighter.policy = "balanced";
    }
    applyToClone(sim, actor.uid, candidate);
    if (sim.winner === null) {
      const opponent = sim.teams[actor.side === 0 ? 1 : 0].find((fighter) => fighter.alive);
      if (opponent) applyToClone(sim, opponent.uid, chooseAction(sim, opponent));
    }
    const mySide = actor.side;
    const outcomeBonus =
      sim.winner === null ? 0 : sim.winner === mySide ? 1_000_000 : sim.winner === "draw" ? 0 : -1_000_000;
    const score = outcomeBonus + stateScore(sim, mySide);
    if (score > bestScore) {
      secondScore = bestScore;
      bestScore = score;
      best = candidate;
    } else if (score > secondScore) {
      secondScore = score;
    }
  }
  if (plannerRecorder && Number.isFinite(secondScore)) {
    plannerRecorder({
      characterId: actor.characterId,
      cardId: actor.cardId,
      candidates: candidates.length,
      bestScore,
      secondScore,
      teamHp: totalMaxHp(battle.teams[actor.side]),
    });
  }
  return best;
}

/* ------------------------------------------------------------------ */
/* Пошаговый бой: нужен интерактивному режиму и тестам «игрок vs ИИ»   */
/* ------------------------------------------------------------------ */

export type BattleSession = {
  battle: Battle;
  queue: Fighter[];
  actor: Fighter | null;
  finished: boolean;
  maxRounds: number;
};

export function createSession(
  teamA: CardSpec[],
  teamB: CardSpec[],
  seed: number | string,
  options: SimulateBattleOptions = {},
): BattleSession {
  return {
    battle: createBattleState(teamA, teamB, createRng(seed), options),
    queue: [],
    actor: null,
    finished: false,
    maxRounds: options.maxRounds ?? RULES.maxRounds,
  };
}

/** Возвращает следующего действующего бойца (или null, если бой закончился). */
export function sessionNextActor(session: BattleSession): Fighter | null {
  if (session.finished) return null;
  const battle = session.battle;
  for (let safety = 0; safety < 64; safety++) {
    if (battle.winner !== null) {
      session.finished = true;
      session.actor = null;
      return null;
    }
    if (session.queue.length === 0) {
      if (battle.round > 0) resetRoundState(battle);
      if (battle.round >= session.maxRounds) {
        finishByCap(battle);
        session.finished = true;
        session.actor = null;
        return null;
      }
      battle.round += 1;
      session.queue = roundOrder(battle);
      if (session.queue.length === 0) {
        finishByCap(battle);
        session.finished = true;
        return null;
      }
    }
    const actor = session.queue.shift();
    if (!actor || !actor.alive) continue;
    battle.actions += 1;
    session.actor = actor;
    return actor;
  }
  session.finished = true;
  return null;
}

export function sessionApply(session: BattleSession, decision: Decision): void {
  const actor = session.actor;
  if (!actor) throw new Error("Нет активного бойца");
  takeTurnWith(session.battle, actor, decision);
  session.actor = null;
  if (session.battle.winner !== null) session.finished = true;
}

export function sessionAuto(session: BattleSession): Decision {
  const actor = session.actor;
  if (!actor) throw new Error("Нет активного бойца");
  return chooseAction(session.battle, actor);
}

export function sessionOutcome(session: BattleSession): BattleOutcome {
  if (session.battle.winner === null) finishByCap(session.battle);
  return battleOutcome(session.battle);
}

function takeTurnWith(battle: Battle, actor: Fighter, decision: Decision): void {
  if (!beginTurn(battle, actor)) return;
  resolveDecision(battle, actor, decision);
}

/* ------------------------------------------------------------------ */
/* Команды и агрегаты                                                  */
/* ------------------------------------------------------------------ */

export const CHARACTER_IDS = Object.keys(CHARACTER_BY_ID);
export const RARITIES = ["common", "uncommon", "rare", "epic", "legendary"] as const;

export function cardSpec(characterId: string, rarity: string = "legendary"): CardSpec {
  const cards = Object.values(CARD_BY_ID).filter((card) => card.characterId === characterId);
  const card = cards.find((candidate) => candidate.rarity === rarity);
  if (!card) throw new Error(`Unknown card ${characterId}/${rarity}`);
  return { characterId, cardId: card.id };
}

export function randomTeam(rng: Rng, rarity?: string): CardSpec[] {
  const pool = CHARACTER_IDS.slice();
  for (let index = pool.length - 1; index > 0; index--) {
    const swap = Math.floor(rng() * (index + 1));
    [pool[index], pool[swap]] = [pool[swap], pool[index]];
  }
  const picked: string[] = [];
  const roles: Record<string, number> = {};
  for (const characterId of pool) {
    const role = CHARACTER_BY_ID[characterId].role;
    if ((roles[role] ?? 0) >= RULES.maxPerRole) continue;
    picked.push(characterId);
    roles[role] = (roles[role] ?? 0) + 1;
    if (picked.length === RULES.teamSize) break;
  }
  return picked.map((characterId) => {
    const cards = Object.values(CARD_BY_ID).filter((card) => card.characterId === characterId);
    const chosen = rarity ? cards.filter((card) => card.rarity === rarity) : cards;
    const card = chosen[Math.floor(rng() * chosen.length)];
    return { characterId, cardId: card.id };
  });
}

export type CharacterAggregate = {
  characterId: string;
  name: string;
  role: Role;
  appearances: number;
  wins: number;
  deaths: number;
  rounds: number;
  basicUses: number;
  specialUses: number;
  damageDealt: number;
  damageTaken: number;
  healingDone: number;
  shieldGiven: number;
};

export type CardAggregate = {
  cardId: string;
  characterId: string;
  rarity: string;
  name: string;
  appearances: number;
  wins: number;
  specialUses: number;
  damageDealt: number;
  healingDone: number;
  shieldGiven: number;
};

export type CompositionAggregate = { appearances: number; wins: number };

export type SimulationResult = {
  mode: string;
  seed: number | string;
  battles: number;
  wins: [number, number];
  draws: number;
  endedByWipe: number;
  endedByCap: number;
  avgRounds: number;
  avgActions: number;
  avgDeaths: number;
  burstBattles: number;
  maxHit: number;
  characters: Record<string, CharacterAggregate>;
  cards: Record<string, CardAggregate>;
  rarities: Record<string, { appearances: number; wins: number; specialUses: number }>;
  roles: Record<Role, CharacterAggregate>;
  compositions: Record<string, CompositionAggregate>;
  decisions: { specials: number; basics: number; skipped: number; specialOffers: number; closeCalls: number };
};

export type SimulationOptions = {
  mode: "random" | "mirror" | "fixed";
  battles: number;
  seed: number | string;
  rarity?: string;
  teamA?: CardSpec[];
  teamB?: CardSpec[];
  policies?: [PolicyName, PolicyName];
  maxRounds?: number;
  resourceMode?: ResourceMode;
};

function emptyCharacter(characterId: string): CharacterAggregate {
  const character = CHARACTER_BY_ID[characterId];
  return {
    characterId,
    name: character.name,
    role: character.role,
    appearances: 0,
    wins: 0,
    deaths: 0,
    rounds: 0,
    basicUses: 0,
    specialUses: 0,
    damageDealt: 0,
    damageTaken: 0,
    healingDone: 0,
    shieldGiven: 0,
  };
}

export function simulate(options: SimulationOptions): SimulationResult {
  if (!Number.isInteger(options.battles) || options.battles < 1) throw new RangeError("battles must be a positive integer");
  const rng = createRng(options.seed);
  const wins: [number, number] = [0, 0];
  let draws = 0;
  let endedByWipe = 0;
  let endedByCap = 0;
  let roundsTotal = 0;
  let actionsTotal = 0;
  let deathsTotal = 0;
  let burstBattles = 0;
  let maxHit = 0;
  const characters: Record<string, CharacterAggregate> = {};
  const cards: Record<string, CardAggregate> = {};
  const rarities: Record<string, { appearances: number; wins: number; specialUses: number }> = {};
  const roles: Record<Role, CharacterAggregate> = {
    striker: emptyCharacter(CHARACTER_IDS.find((id) => CHARACTER_BY_ID[id].role === "striker") as string),
    guardian: emptyCharacter(CHARACTER_IDS.find((id) => CHARACTER_BY_ID[id].role === "guardian") as string),
    seer: emptyCharacter(CHARACTER_IDS.find((id) => CHARACTER_BY_ID[id].role === "seer") as string),
  };
  for (const key of ["striker", "guardian", "seer"] as Role[]) {
    roles[key].characterId = key;
    roles[key].name = ROLES[key].name;
    roles[key].role = key;
  }
  const compositions: Record<string, CompositionAggregate> = {};
  const decisions = { specials: 0, basics: 0, skipped: 0, specialOffers: 0, closeCalls: 0 };

  for (let battleIndex = 0; battleIndex < options.battles; battleIndex++) {
    let teamA: CardSpec[];
    let teamB: CardSpec[];
    if (options.mode === "fixed") {
      if (!options.teamA || !options.teamB) throw new Error("fixed mode requires teamA and teamB");
      teamA = options.teamA;
      teamB = options.teamB;
    } else if (options.mode === "mirror") {
      teamA = randomTeam(rng, options.rarity);
      teamB = teamA.map((spec) => ({ ...spec }));
    } else {
      teamA = randomTeam(rng, options.rarity);
      teamB = randomTeam(rng, options.rarity);
    }
    const outcome = simulateBattle(teamA, teamB, rng, {
      policies: options.policies,
      resourceMode: options.resourceMode,
      maxRounds: options.maxRounds,
    });
    roundsTotal += outcome.rounds;
    actionsTotal += outcome.actions;
    deathsTotal += outcome.deaths;
    maxHit = Math.max(maxHit, outcome.maxHit);
    if (outcome.endedBy === "wipe") endedByWipe += 1;
    else endedByCap += 1;
    if (outcome.firstDeathRound !== null && outcome.firstDeathRound <= RULES.burstRound) burstBattles += 1;
    if (outcome.winner === "draw") draws += 1;
    else wins[outcome.winner] += 1;

    const compositionKey = teamA.map((spec) => spec.characterId).sort().join("+");
    const composition = (compositions[compositionKey] ??= { appearances: 0, wins: 0 });
    composition.appearances += 1;
    if (outcome.winner === 0) composition.wins += 1;

    for (const fighter of outcome.fighters) {
      const character = (characters[fighter.characterId] ??= emptyCharacter(fighter.characterId));
      character.appearances += 1;
      const won = (fighter.side === 0 && outcome.winner === 0) || (fighter.side === 1 && outcome.winner === 1);
      if (won) character.wins += 1;
      character.deaths += fighter.stats.deaths;
      character.rounds += fighter.stats.turns;
      character.basicUses += fighter.stats.basicUses;
      character.specialUses += fighter.stats.specialUses;
      character.damageDealt += fighter.stats.damageDealt;
      character.damageTaken += fighter.stats.damageTaken;
      character.healingDone += fighter.stats.healingDone;
      character.shieldGiven += fighter.stats.shieldGiven;
      decisions.specials += fighter.stats.specialUses;
      decisions.basics += fighter.stats.basicUses;
      decisions.skipped += fighter.stats.skipped;
      decisions.specialOffers += fighter.stats.specialOffers;
      decisions.closeCalls += fighter.stats.closeCalls;

      const role = roles[fighter.role];
      role.appearances += 1;
      if (won) role.wins += 1;
      role.deaths += fighter.stats.deaths;
      role.rounds += fighter.stats.turns;
      role.basicUses += fighter.stats.basicUses;
      role.specialUses += fighter.stats.specialUses;
      role.damageDealt += fighter.stats.damageDealt;
      role.damageTaken += fighter.stats.damageTaken;
      role.healingDone += fighter.stats.healingDone;
      role.shieldGiven += fighter.stats.shieldGiven;

      const cardDef = CARD_BY_ID[fighter.cardId];
      const card = (cards[fighter.cardId] ??= {
        cardId: fighter.cardId,
        characterId: fighter.characterId,
        rarity: cardDef.rarity,
        name: cardDef.name,
        appearances: 0,
        wins: 0,
        specialUses: 0,
        damageDealt: 0,
        healingDone: 0,
        shieldGiven: 0,
      });
      card.appearances += 1;
      if (won) card.wins += 1;
      card.specialUses += fighter.stats.specialUses;
      card.damageDealt += fighter.stats.damageDealt;
      card.healingDone += fighter.stats.healingDone;
      card.shieldGiven += fighter.stats.shieldGiven;

      const rarity = (rarities[cardDef.rarity] ??= { appearances: 0, wins: 0, specialUses: 0 });
      rarity.appearances += 1;
      if (won) rarity.wins += 1;
      rarity.specialUses += fighter.stats.specialUses;
    }
  }

  return {
    mode: options.mode,
    seed: options.seed,
    battles: options.battles,
    wins,
    draws,
    endedByWipe,
    endedByCap,
    avgRounds: roundsTotal / options.battles,
    avgActions: actionsTotal / options.battles,
    avgDeaths: deathsTotal / options.battles,
    burstBattles,
    maxHit,
    characters,
    cards,
    rarities,
    roles,
    compositions,
    decisions,
  };
}

/** Готовые команды для сценариев: по одной карте на персонажа. */
export function team(characterIds: string[], rarity = "legendary"): CardSpec[] {
  const specs = characterIds.map((id) => cardSpec(id, rarity));
  assertUniqueCharacters(specs);
  return specs;
}

export function roleOf(characterId: string): Role {
  return CHARACTER_BY_ID[characterId].role;
}

export function roleLabel(role: Role): string {
  return ROLES[role].name;
}
