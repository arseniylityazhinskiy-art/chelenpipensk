/**
 * Движок экспериментальной боевой системы v2.
 *
 * Отдельный исследовательский модуль: не подключён к приложению, API или БД.
 * Старый симулятор `tools/balance-simulator/` остаётся без изменений.
 *
 * Основные отличия от v1:
 * - шкала хода (turn meter) вместо жёстких раундов: карты действуют по скорости;
 * - у каждой карты базовая атака, способность с перезарядкой и пассивка роли;
 * - усиления и ослабления с длительностью в собственных ходах карты;
 * - провокация, оглушение, блок способностей и блок лечения;
 * - лимит боя по суммарным действиям, а не по раундам.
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
  type TargetKind,
} from "./config.ts";

export type Rng = () => number;

/** Детерминированный генератор: строка или число → стабильная последовательность. */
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
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export type Effect = { id: EffectId; turns: number };

export type FighterStats = {
  turns: number;
  basicUses: number;
  specialUses: number;
  damageDealt: number;
  specialDamage: number;
  damageTaken: number;
  healingDone: number;
  healingReceived: number;
  kills: number;
  deaths: number;
  stunnedTurns: number;
  effectsApplied: number;
  tmGiven: number;
  crits: number;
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
  attack: number;
  defense: number;
  speed: number;
  tm: number;
  alive: boolean;
  cooldown: number;
  effects: Effect[];
  basic: Ability;
  special: Ability;
  stats: FighterStats;
};

export type CardSpec = { characterId: string; cardId: string };

type Battle = {
  rng: Rng;
  teams: [Fighter[], Fighter[]];
  actions: number;
  winner: 0 | 1 | "draw" | null;
  endedBy: "wipe" | "cap" | null;
  deaths: number;
  firstDeathAction: number | null;
  noProgress: number;
  maxNoProgress: number;
  maxHit: number;
  maxActions: number;
};

export type FighterOutcome = {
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
};

export type BattleOutcome = {
  winner: 0 | 1 | "draw";
  actions: number;
  endedBy: "wipe" | "cap";
  deaths: number;
  firstDeathAction: number | null;
  maxNoProgress: number;
  maxHit: number;
  hpLeftPct: [number, number];
  fighters: FighterOutcome[];
};

const emptyStats = (): FighterStats => ({
  turns: 0,
  basicUses: 0,
  specialUses: 0,
  damageDealt: 0,
  specialDamage: 0,
  damageTaken: 0,
  healingDone: 0,
  healingReceived: 0,
  kills: 0,
  deaths: 0,
  stunnedTurns: 0,
  effectsApplied: 0,
  tmGiven: 0,
  crits: 0,
});

export function makeFighter(spec: CardSpec, side: 0 | 1, uid: string): Fighter {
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
    attack: character.attack,
    defense: character.defense,
    speed: character.speed,
    tm: 0,
    alive: true,
    cooldown: Math.max(0, card.ability.cooldown - 3),
    effects: [],
    basic,
    special: card.ability,
    stats: emptyStats(),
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
  return fighter.speed * effectStat(fighter, "spd");
}

function aliveAllies(battle: Battle, fighter: Fighter): Fighter[] {
  return battle.teams[fighter.side].filter((unit) => unit.alive);
}
function aliveEnemies(battle: Battle, fighter: Fighter): Fighter[] {
  return battle.teams[fighter.side === 0 ? 1 : 0].filter((unit) => unit.alive);
}

/** Одиночные враждебные цели обязаны учитывать провокацию. */
export function attackTargets(battle: Battle, fighter: Fighter, ignoreTaunt = false): Fighter[] {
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

function bestBuffAlly(battle: Battle, fighter: Fighter, effect?: EffectId): Fighter | undefined {
  const allies = aliveAllies(battle, fighter).filter((ally) => !effect || !hasEffect(ally, effect));
  const pool = allies.length > 0 ? allies : aliveAllies(battle, fighter);
  return pool.slice().sort((a, b) => effectiveAttack(b) - effectiveAttack(a) || b.hp - a.hp)[0];
}

function chooseTargets(battle: Battle, actor: Fighter, kind: TargetKind, chosen?: Fighter, ignoreTaunt = false): Fighter[] {
  switch (kind) {
    case "self":
      return [actor];
    case "lowestAlly": {
      const target = lowestHpAlly(battle, actor);
      return target ? [target] : [];
    }
    case "bestAlly": {
      const target = bestBuffAlly(battle, actor);
      return target ? [target] : [];
    }
    case "allAllies":
      return aliveAllies(battle, actor);
    case "enemy": {
      const legal = attackTargets(battle, actor, ignoreTaunt);
      if (chosen && legal.some((unit) => unit.uid === chosen.uid)) return [chosen];
      const target = legal.slice().sort((a, b) => a.hp - b.hp || a.hp / a.maxHp - b.hp / b.maxHp)[0];
      return target ? [target] : [];
    }
    case "allEnemies":
      return aliveEnemies(battle, actor);
  }
}

function addEffect(battle: Battle, actor: Fighter | null, target: Fighter, id: EffectId, turns: number): void {
  if (!target.alive) return;
  const bonus = actor && actor.uid === target.uid ? 1 : 0;
  const duration = turns + bonus;
  const existing = target.effects.find((effect) => effect.id === id);
  if (existing) existing.turns = Math.max(existing.turns, duration);
  else target.effects.push({ id, turns: duration });
  if (id === "stun") target.tm = 0;
  if (actor) actor.stats.effectsApplied += 1;
}

function tickEffects(fighter: Fighter): void {
  for (const effect of fighter.effects) effect.turns -= 1;
  fighter.effects = fighter.effects.filter((effect) => effect.turns > 0);
}

function healTarget(battle: Battle, actor: Fighter | null, target: Fighter, pct: number): void {
  if (!target.alive || hasEffect(target, "healBlock")) return;
  const amount = Math.min(Math.round(target.maxHp * pct), target.maxHp - target.hp);
  if (amount <= 0) return;
  target.hp += amount;
  target.stats.healingReceived += amount;
  if (actor) actor.stats.healingDone += amount;
  battle.noProgress = 0;
}

function applyDamage(battle: Battle, source: Fighter | null, target: Fighter, amount: number, crit: boolean): void {
  if (!target.alive || amount <= 0) return;
  const dealt = Math.min(target.hp, amount);
  target.hp -= dealt;
  target.stats.damageTaken += dealt;
  if (source) {
    source.stats.damageDealt += dealt;
    if (crit) source.stats.crits += 1;
  }
  battle.maxHit = Math.max(battle.maxHit, dealt);
  battle.noProgress = 0;
  if (target.hp <= 0) {
    target.hp = 0;
    target.alive = false;
    target.stats.deaths = 1;
    battle.deaths += 1;
    if (battle.firstDeathAction === null) battle.firstDeathAction = battle.actions;
    if (source) source.stats.kills += 1;
  }
}

function resolveHit(
  battle: Battle,
  actor: Fighter,
  target: Fighter,
  mult: number,
  direct: boolean,
  specialDamage: boolean,
  singleTarget: boolean,
): number {
  if (!target.alive) return 0;
  let damage = effectiveAttack(actor) * mult;
  if (!direct) damage *= RULES.armorConstant / (RULES.armorConstant + effectiveDefense(target));
  if (actor.role === "attacker" && target.hp / target.maxHp <= RULES.executeThreshold) damage *= 1 + RULES.executeBonus;
  // «Прикрытие» защитника: союзники получают меньше урона от одиночных атак.
  if (singleTarget && aliveAllies(battle, target).some((ally) => ally.role === "tank") && (target.role !== "tank" || RULES.tankCoverSelf)) {
    damage *= 1 - RULES.tankCoverMitigation;
  }
  let crit = false;
  if (!direct && battle.rng() < RULES.critChance) {
    crit = true;
    damage *= RULES.critMultiplier;
  }
  damage *= 1 + RULES.escalationBonusPerStep * Math.max(0, Math.floor((battle.actions - RULES.escalationStartAction) / RULES.escalationStepActions));
  const rounded = Math.max(1, Math.round(damage));
  const before = actor.stats.damageDealt;
  applyDamage(battle, actor, target, rounded, crit);
  if (specialDamage) actor.stats.specialDamage += actor.stats.damageDealt - before;
  // Ответный удар: только на одиночную атаку и без цепочки ответов.
  if (singleTarget && target.alive && hasEffect(target, "retribution") && actor.alive) {
    resolveHit(battle, target, actor, RULES.retributionMult, false, false, false);
  }
  return rounded;
}

function applySteps(battle: Battle, actor: Fighter, steps: Step[], chosen: Fighter | undefined, specialDamage: boolean): void {
  const ignoreTaunt = specialDamage;
  for (const step of steps) {
    if (battle.winner !== null) return;
    if (step.t === "damage") {
      const targets = step.target === "allEnemies" ? aliveEnemies(battle, actor) : chooseTargets(battle, actor, "enemy", chosen, ignoreTaunt);
      for (const target of targets) {
        for (let index = 0; index < step.hits; index++) {
          if (!target.alive) break;
          resolveHit(battle, actor, target, step.mult, step.direct, specialDamage, step.target === "enemy");
        }
      }
    } else if (step.t === "heal") {
      for (const target of chooseTargets(battle, actor, step.target)) healTarget(battle, actor, target, step.pct);
    } else if (step.t === "effect") {
      const effectTargets = chooseTargets(battle, actor, step.target, chosen, ignoreTaunt);
      for (const target of effectTargets) addEffect(battle, actor, target, step.effect, step.turns);
    } else if (step.t === "tm") {
      for (const target of chooseTargets(battle, actor, step.target, chosen, ignoreTaunt)) {
        target.tm = Math.max(0, Math.min(RULES.turnMeterScale - 1, target.tm + step.pct * (RULES.turnMeterScale / 100)));
        if (step.pct > 0) actor.stats.tmGiven += step.pct;
      }
    } else if (step.t === "dispel") {
      for (const target of chooseTargets(battle, actor, step.target, chosen, ignoreTaunt)) {
        target.effects = target.effects.filter((effect) => EFFECTS[effect.id].kind !== step.kind);
      }
    } else {
      const option = step.options[Math.floor(battle.rng() * step.options.length)];
      applySteps(battle, actor, option, chosen, specialDamage);
    }
  }
}

type StepProfile = {
  damage: boolean;
  heal: boolean;
  teamBuff: boolean;
  singleBuff: boolean;
  debuff: boolean;
  tm: boolean;
  firstBuff?: EffectId;
  firstDebuff?: EffectId;
};

function profileOf(steps: Step[]): StepProfile {
  const profile: StepProfile = { damage: false, heal: false, teamBuff: false, singleBuff: false, debuff: false, tm: false };
  const walk = (list: Step[]): void => {
    for (const step of list) {
      if (step.t === "damage") profile.damage = true;
      else if (step.t === "heal") profile.heal = true;
      else if (step.t === "tm") profile.tm = true;
      else if (step.t === "effect") {
        const kind = EFFECTS[step.effect].kind;
        if (kind === "buff") {
          if (step.target === "allAllies") profile.teamBuff = true;
          else profile.singleBuff = true;
          profile.firstBuff ??= step.effect;
        } else {
          profile.debuff = true;
          profile.firstDebuff ??= step.effect;
        }
      } else if (step.t === "chance") for (const option of step.options) walk(option);
    }
  };
  walk(steps);
  return profile;
}

export type Decision = { ability: Ability; special: boolean; target?: Fighter };

export function chooseAction(battle: Battle, actor: Fighter): Decision {
  const special = actor.special;
  const canUseSpecial = actor.cooldown === 0 && !hasEffect(actor, "abilityBlock");
  const basic: Decision = { ability: actor.basic, special: false, target: chooseTargets(battle, actor, "enemy")[0] };
  if (!canUseSpecial) return basic;
  const profile = profileOf(special.steps);
  const enemies = attackTargets(battle, actor, true);
  const focus = enemies.slice().sort((a, b) => a.hp - b.hp || a.hp / a.maxHp - b.hp / b.maxHp)[0];
  if (profile.damage) return { ability: special, special: true, target: focus };
  const lowAlly = lowestHpAlly(battle, actor);
  if (profile.heal && lowAlly && lowAlly.hp / lowAlly.maxHp < 0.85) return { ability: special, special: true, target: lowAlly };
  if (profile.tm) return { ability: special, special: true, target: lowAlly };
  if (profile.teamBuff) {
    const needs = aliveAllies(battle, actor).some((ally) => !profile.firstBuff || !hasEffect(ally, profile.firstBuff));
    if (needs) return { ability: special, special: true, target: bestBuffAlly(battle, actor, profile.firstBuff) };
  }
  if (profile.singleBuff) {
    const ally = bestBuffAlly(battle, actor, profile.firstBuff);
    if (ally && (!profile.firstBuff || !hasEffect(ally, profile.firstBuff))) {
      return { ability: special, special: true, target: ally };
    }
  }
  if (profile.debuff) {
    const target = focus && (!profile.firstDebuff || !hasEffect(focus, profile.firstDebuff)) ? focus : undefined;
    if (target) return { ability: special, special: true, target };
  }
  if (profile.firstBuff && (profile.firstBuff === "defenseUp" || profile.firstBuff === "taunt") && actor.hp / actor.maxHp < 0.8) {
    return { ability: special, special: true, target: actor };
  }
  return basic;
}

function takeTurn(battle: Battle, actor: Fighter): void {
  actor.stats.turns += 1;
  if (hasEffect(actor, "stun")) {
    actor.stats.stunnedTurns += 1;
    tickEffects(actor);
    return;
  }
  if (hasEffect(actor, "dot")) applyDamage(battle, null, actor, Math.max(1, Math.round(actor.maxHp * RULES.dotPercent)), false);
  if (hasEffect(actor, "hot")) healTarget(battle, actor, actor, RULES.hotPercent);
  if (!actor.alive) {
    checkBattleEnd(battle);
    return;
  }
  if (actor.role === "support") {
    const lowAlly = lowestHpAlly(battle, actor);
    if (lowAlly && lowAlly.uid !== actor.uid) {
      lowAlly.tm = Math.min(RULES.turnMeterScale - 1, lowAlly.tm + RULES.supportTurnMeterGift * RULES.turnMeterScale);
      actor.stats.tmGiven += RULES.supportTurnMeterGift * 100;
    }
  }
  const decision = chooseAction(battle, actor);
  if (decision.special) {
    actor.stats.specialUses += 1;
    applySteps(battle, actor, decision.ability.steps, decision.target, true);
    actor.cooldown = decision.ability.cooldown;
  } else {
    actor.stats.basicUses += 1;
    applySteps(battle, actor, decision.ability.steps, decision.target, false);
    actor.cooldown = Math.max(0, actor.cooldown - 1);
  }
  tickEffects(actor);
  checkBattleEnd(battle);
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

/**
 * Шкала хода без «залипания» на максимуме: переполнение сохраняется, поэтому
 * более быстрая карта действительно обгоняет, а не ждёт в очереди.
 * Равенство времени до хода разрешается случайно: иначе сторона A получала бы
 * системное преимущество первого удара (проверено зеркальными прогонами).
 */
function pickNextActor(battle: Battle): Fighter {
  const alive = [...battle.teams[0], ...battle.teams[1]].filter((fighter) => fighter.alive);
  let bestTime = Number.POSITIVE_INFINITY;
  for (const fighter of alive) {
    const time = (RULES.turnMeterScale - fighter.tm) / effectiveSpeed(fighter);
    if (time < bestTime) bestTime = time;
  }
  const candidates = alive.filter((fighter) => (RULES.turnMeterScale - fighter.tm) / effectiveSpeed(fighter) <= bestTime + 1e-9);
  const actor = candidates[Math.floor(battle.rng() * candidates.length)];
  for (const fighter of alive) fighter.tm += effectiveSpeed(fighter) * bestTime;
  actor.tm -= RULES.turnMeterScale;
  return actor;
}

function totalHp(team: Fighter[]): number {
  return team.reduce((sum, fighter) => sum + fighter.hp, 0);
}

function buildFighter(spec: CardSpec, side: 0 | 1, uid: string, speedBias?: number): Fighter {
  const fighter = makeFighter(spec, side, uid);
  if (speedBias && speedBias !== 1) fighter.speed = Math.round(fighter.speed * speedBias);
  return fighter;
}

export function simulateBattle(
  teamA: CardSpec[],
  teamB: CardSpec[],
  rng: Rng,
  options: { maxActions?: number; speedBias?: [number, number] } = {},
): BattleOutcome {
  const battle: Battle = {
    rng,
    teams: [
      teamA.map((spec, index) => buildFighter(spec, 0, `${0}-${index}`, options.speedBias?.[0])),
      teamB.map((spec, index) => buildFighter(spec, 1, `${1}-${index}`, options.speedBias?.[1])),
    ],
    actions: 0,
    winner: null,
    endedBy: null,
    deaths: 0,
    firstDeathAction: null,
    noProgress: 0,
    maxNoProgress: 0,
    maxHit: 0,
    maxActions: options.maxActions ?? RULES.maxActions,
  };
  for (const fighter of [...battle.teams[0], ...battle.teams[1]]) {

  }

  while (battle.winner === null && battle.actions < battle.maxActions) {
    const before = totalHp(battle.teams[0]) + totalHp(battle.teams[1]);
    const actor = pickNextActor(battle);
    battle.actions += 1;
    takeTurn(battle, actor);
    const after = totalHp(battle.teams[0]) + totalHp(battle.teams[1]);
    if (after === before && battle.winner === null) {
      battle.noProgress += 1;
      battle.maxNoProgress = Math.max(battle.maxNoProgress, battle.noProgress);
    } else {
      battle.noProgress = 0;
    }
  }

  if (battle.winner === null) {
    const shareA = totalHp(battle.teams[0]) / battle.teams[0].reduce((sum, fighter) => sum + fighter.maxHp, 0);
    const shareB = totalHp(battle.teams[1]) / battle.teams[1].reduce((sum, fighter) => sum + fighter.maxHp, 0);
    battle.winner = shareA > shareB + 1e-9 ? 0 : shareB > shareA + 1e-9 ? 1 : "draw";
    battle.endedBy = "cap";
  }

  const hpPercent = (team: Fighter[]): number =>
    Math.round((totalHp(team) / team.reduce((sum, fighter) => sum + fighter.maxHp, 0)) * 10000) / 100;

  return {
    winner: battle.winner,
    actions: battle.actions,
    endedBy: battle.endedBy ?? "cap",
    deaths: battle.deaths,
    firstDeathAction: battle.firstDeathAction,
    maxNoProgress: battle.maxNoProgress,
    maxHit: battle.maxHit,
    hpLeftPct: [hpPercent(battle.teams[0]), hpPercent(battle.teams[1])],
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

/* ------------------------------------------------------------------ */
/* Команды и агрегированные метрики                                    */
/* ------------------------------------------------------------------ */

const CHARACTER_IDS = Object.keys(CHARACTER_BY_ID);
const RARITIES = ["common", "uncommon", "rare", "epic", "legendary"];

function pickCardsForCharacter(characterId: string, partition: Rng, rarity?: string): CardSpec {
  const cards = Object.values(CARD_BY_ID).filter((card) => card.characterId === characterId);
  const chosen = rarity ? cards.filter((card) => card.rarity === rarity) : cards;
  const card = chosen[Math.floor(partition() * chosen.length)];
  return { characterId, cardId: card.id };
}

export function randomTeam(rng: Rng, rarity?: string): CardSpec[] {
  const pool = CHARACTER_IDS.slice();
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, 3).map((characterId) => pickCardsForCharacter(characterId, rng, rarity));
}

export type SimulationMode = "random" | "mirror" | "fixed";

export type SimulationOptions = {
  mode: SimulationMode;
  battles: number;
  seed: number | string;
  teamA?: CardSpec[];
  teamB?: CardSpec[];
  speedBiasA?: number;
  speedBiasB?: number;
  rarity?: string;
  maxActions?: number;
};

export type CharacterAggregate = {
  characterId: string;
  name: string;
  role: Role;
  appearances: number;
  wins: number;
  deaths: number;
  turns: number;
  basicUses: number;
  specialUses: number;
  damageDealt: number;
  specialDamage: number;
  damageTaken: number;
  healingDone: number;
  kills: number;
  crits: number;
  stunnedTurns: number;
  effectsApplied: number;
};

export type CardAggregate = {
  cardId: string;
  characterId: string;
  rarity: string;
  name: string;
  abilityName: string;
  appearances: number;
  wins: number;
  specialUses: number;
  specialDamage: number;
  turns: number;
  deaths: number;
};

export type SimulationResult = {
  mode: SimulationMode;
  seed: number | string;
  battles: number;
  wins: [number, number];
  draws: number;
  endedByWipe: number;
  endedByCap: number;
  avgActions: number;
  avgSeconds: number;
  avgDeaths: number;
  burstBattles: number;
  stallBattles: number;
  avgMaxNoProgress: number;
  maxHit: number;
  avgFirstDeathAction: number | null;
  characters: Record<string, CharacterAggregate>;
  cards: Record<string, CardAggregate>;
  rarities: Record<string, { appearances: number; wins: number; specialUses: number }>;
  roles: Record<Role, CharacterAggregate & { count: number }>;
  compositions: Record<string, { appearances: number; wins: number }>;
  recentOutcomes: { winner: 0 | 1 | "draw"; actions: number; endedBy: string }[];
};

function emptyCharacterAggregate(characterId: string): CharacterAggregate {
  const character = CHARACTER_BY_ID[characterId];
  return {
    characterId,
    name: character.name,
    role: character.role,
    appearances: 0,
    wins: 0,
    deaths: 0,
    turns: 0,
    basicUses: 0,
    specialUses: 0,
    damageDealt: 0,
    specialDamage: 0,
    damageTaken: 0,
    healingDone: 0,
    kills: 0,
    crits: 0,
    stunnedTurns: 0,
    effectsApplied: 0,
  };
}

function emptyRoleAggregate(role: Role): CharacterAggregate & { count: number } {
  return {
    characterId: role,
    name: ROLES[role].name,
    role,
    appearances: 0,
    wins: 0,
    deaths: 0,
    turns: 0,
    basicUses: 0,
    specialUses: 0,
    damageDealt: 0,
    specialDamage: 0,
    damageTaken: 0,
    healingDone: 0,
    kills: 0,
    crits: 0,
    stunnedTurns: 0,
    effectsApplied: 0,
    count: 0,
  };
}

export function simulate(options: SimulationOptions): SimulationResult {
  if (!Number.isInteger(options.battles) || options.battles < 1) throw new RangeError("battles must be a positive integer");
  const rng = createRng(options.seed);
  const wins: [number, number] = [0, 0];
  let draws = 0;
  let endedByWipe = 0;
  let endedByCap = 0;
  let actionsTotal = 0;
  let deathsTotal = 0;
  let burstBattles = 0;
  let stallBattles = 0;
  let noProgressTotal = 0;
  let maxHit = 0;
  let firstDeathSum = 0;
  let firstDeathCount = 0;

  const characters: Record<string, CharacterAggregate> = {};
  const cards: Record<string, CardAggregate> = {};
  const rarities: Record<string, { appearances: number; wins: number; specialUses: number }> = {};
  const roles = {
    attacker: emptyRoleAggregate("attacker"),
    tank: emptyRoleAggregate("tank"),
    support: emptyRoleAggregate("support"),
  };
  const compositions: Record<string, { appearances: number; wins: number }> = {};
  const recentOutcomes: SimulationResult["recentOutcomes"] = [];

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
      maxActions: options.maxActions,
      speedBias: [options.speedBiasA ?? 1, options.speedBiasB ?? 1],
    });
    actionsTotal += outcome.actions;
    deathsTotal += outcome.deaths;
    noProgressTotal += outcome.maxNoProgress;
    maxHit = Math.max(maxHit, outcome.maxHit);
    if (outcome.endedBy === "wipe") endedByWipe += 1;
    else endedByCap += 1;
    if (outcome.firstDeathAction !== null) {
      firstDeathSum += outcome.firstDeathAction;
      firstDeathCount += 1;
      if (outcome.firstDeathAction < RULES.burstAction) burstBattles += 1;
    }
    if (outcome.maxNoProgress >= RULES.stallActions) stallBattles += 1;
    if (outcome.winner === "draw") draws += 1;
    else wins[outcome.winner] += 1;

    const compositionKey = teamA.map((spec) => spec.characterId).sort().join("+");
    const composition = (compositions[compositionKey] ??= { appearances: 0, wins: 0 });
    composition.appearances += 1;
    if (outcome.winner === 0) composition.wins += 1;

    if (recentOutcomes.length < 20) recentOutcomes.push({ winner: outcome.winner, actions: outcome.actions, endedBy: outcome.endedBy });

    for (const fighter of outcome.fighters) {
      const character = (characters[fighter.characterId] ??= emptyCharacterAggregate(fighter.characterId));
      character.appearances += 1;
      if (fighter.side === 0 && outcome.winner === 0) character.wins += 1;
      if (fighter.side === 1 && outcome.winner === 1) character.wins += 1;
      character.deaths += fighter.stats.deaths;
      character.turns += fighter.stats.turns;
      character.basicUses += fighter.stats.basicUses;
      character.specialUses += fighter.stats.specialUses;
      character.damageDealt += fighter.stats.damageDealt;
      character.specialDamage += fighter.stats.specialDamage;
      character.damageTaken += fighter.stats.damageTaken;
      character.healingDone += fighter.stats.healingDone;
      character.kills += fighter.stats.kills;
      character.crits += fighter.stats.crits;
      character.stunnedTurns += fighter.stats.stunnedTurns;
      character.effectsApplied += fighter.stats.effectsApplied;

      const role = roles[fighter.role];
      role.appearances += 1;
      if ((fighter.side === 0 && outcome.winner === 0) || (fighter.side === 1 && outcome.winner === 1)) role.wins += 1;
      role.deaths += fighter.stats.deaths;
      role.turns += fighter.stats.turns;
      role.damageDealt += fighter.stats.damageDealt;
      role.damageTaken += fighter.stats.damageTaken;
      role.healingDone += fighter.stats.healingDone;
      role.specialUses += fighter.stats.specialUses;
      role.basicUses += fighter.stats.basicUses;
      role.kills += fighter.stats.kills;
      role.effectsApplied += fighter.stats.effectsApplied;
      role.count += 1;

      const card = CARD_BY_ID[fighter.cardId];
      const cardAggregate = (cards[fighter.cardId] ??= {
        cardId: fighter.cardId,
        characterId: fighter.characterId,
        rarity: card.rarity,
        name: card.name,
        abilityName: card.ability.name,
        appearances: 0,
        wins: 0,
        specialUses: 0,
        specialDamage: 0,
        turns: 0,
        deaths: 0,
      });
      cardAggregate.appearances += 1;
      if ((fighter.side === 0 && outcome.winner === 0) || (fighter.side === 1 && outcome.winner === 1)) cardAggregate.wins += 1;
      cardAggregate.specialUses += fighter.stats.specialUses;
      cardAggregate.specialDamage += fighter.stats.specialDamage;
      cardAggregate.turns += fighter.stats.turns;
      cardAggregate.deaths += fighter.stats.deaths;

      const rarity = (rarities[card.rarity] ??= { appearances: 0, wins: 0, specialUses: 0 });
      rarity.appearances += 1;
      if ((fighter.side === 0 && outcome.winner === 0) || (fighter.side === 1 && outcome.winner === 1)) rarity.wins += 1;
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
    avgActions: actionsTotal / options.battles,
    avgSeconds: (actionsTotal / options.battles) * RULES.secondsPerAction,
    avgDeaths: deathsTotal / options.battles,
    burstBattles,
    stallBattles,
    avgMaxNoProgress: noProgressTotal / options.battles,
    maxHit,
    avgFirstDeathAction: firstDeathCount > 0 ? firstDeathSum / firstDeathCount : null,
    characters,
    cards,
    rarities,
    roles,
    compositions,
    recentOutcomes,
  };
}

export { CHARACTER_IDS, RARITIES };
