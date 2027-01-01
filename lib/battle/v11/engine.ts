/**
 * Боевой движок «ЧленПипенск» v1.1.
 *
 * Реализован с нуля по Chelenpipensk_Combat_Spec_v1.1 (и Game Design Freeze v0.1).
 * Из боевой системы v3 ничего не используется: нет стата защиты, брони, критов,
 * ролей, пассивных способностей, процентных эффектов, джиттера инициативы и
 * натиска/увядания.
 *
 * Правила, реализованные здесь:
 * - 3 на 3, максимум 20 раундов;
 * - порядок по SPD, сортировка в начале раунда, при равенстве — случайно в
 *   начале раунда и фиксированно до его конца;
 * - 2 ОД на ход, комбинации действий, неиспользованные ОД сгорают;
 * - обычная атака по версии правил; способности за 1 или 2 ОД со своим КД;
 * - защита −30 % следующего попадания, снимается после него;
 * - восемь эффектов с длительностью 2 собственных хода и правилами наложения;
 * - порядок начала хода: жизнь → горение → смерть → яд → смерть → регенерация →
 *   пересчёт ATK/SPD → 2 ОД;
 * - комбо: шаги выполняются по порядку, гибель цели отменяет оставшиеся удары;
 * - массовый урон рассчитывается до изменения HP и применяется одновременно;
 * - бой завершается при вымирании стороны; ничья при одновременном уничтожении
 *   обеих команд или равном суммарном HP после 20-го раунда.
 */
import { basicDamage, CURRENT_RULES, ORIGINAL_BY_ID, type RulesVersion, CARD_V11_BY_ID } from "./cards";
import type {
  AbilityData,
  ActiveEffect,
  AvailableAbility,
  BattleAction,
  BattleLogEntry,
  BattleState,
  BattleSummary,
  CardData,
  EffectId,
  EffectStep,
  FighterState,
  Side,
  Step,
  TargetKind,
} from "./types";

export const OD_PER_TURN = 2;
export const MAX_ROUNDS = 20;
export const DEFENSE_REDUCTION = 0.3;
export const EFFECT_TURNS = 2;
export const POISON_MAX_STACKS = 3;
export const TEAM_SIZE = 3;
export const MAX_VERSIONS_PER_CHARACTER = 2;

export type BattleRuleCode =
  | "battle-finished"
  | "not-active"
  | "unknown-card"
  | "invalid-team"
  | "insufficient-od"
  | "on-cooldown"
  | "already-used"
  | "invalid-target"
  | "no-targets"
  | "ability-unavailable";

export class BattleRuleError extends Error {
  constructor(
    readonly code: BattleRuleCode,
    message: string,
  ) {
    super(message);
    this.name = "BattleRuleError";
  }
}

/* ------------------------------------------------------------------ */
/* Случайность: состояние хранится числом, бой можно сохранить в БД.   */
/* ------------------------------------------------------------------ */

function hashSeed(seed: string): number {
  let hash = 2166136261;
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function nextRandom(state: BattleState): number {
  // mulberry32
  state.rngState = (state.rngState + 0x6d2b79f5) >>> 0;
  let value = state.rngState;
  value = Math.imul(value ^ (value >>> 15), value | 1);
  value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
  return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
}

/* ------------------------------------------------------------------ */
/* Статы и вспомогательные функции                                     */
/* ------------------------------------------------------------------ */

function effectOf(fighter: FighterState, id: EffectId): ActiveEffect | undefined {
  return fighter.effects.find((effect) => effect.id === id);
}

function effectSum(fighter: FighterState, id: EffectId): number {
  return effectOf(fighter, id)?.value ?? 0;
}

/** Текущий ATK: базовый + усиления − ослабления, не ниже нуля. */
export function effectiveAtk(fighter: FighterState): number {
  return Math.max(0, fighter.baseAtk + effectSum(fighter, "atkup") - effectSum(fighter, "weaken"));
}

/** Текущая SPD: может быть отрицательной (Combat Spec §4). */
export function effectiveSpd(fighter: FighterState): number {
  return fighter.baseSpd + effectSum(fighter, "spdup") - effectSum(fighter, "slow");
}

export function cardOf(cardId: string, rules: RulesVersion = CURRENT_RULES): CardData {
  const card = (rules === 1 ? ORIGINAL_BY_ID : CARD_V11_BY_ID)[cardId];
  if (!card) throw new BattleRuleError("unknown-card", `Неизвестная карта ${cardId}`);
  return card;
}

export function aliveFighters(state: BattleState, side: Side): FighterState[] {
  return Object.values(state.fighters).filter((fighter) => fighter.alive && fighter.side === side);
}

export function allFighters(state: BattleState): FighterState[] {
  return Object.values(state.fighters);
}

export function fighterByUid(state: BattleState, uid: string): FighterState | undefined {
  return state.fighters[uid];
}

export function activeFighter(state: BattleState): FighterState | undefined {
  return state.activeUid ? state.fighters[state.activeUid] : undefined;
}

function opponentSide(side: Side): Side {
  return side === 0 ? 1 : 0;
}

function log(state: BattleState, entry: Omit<BattleLogEntry, "round" | "turn">): void {
  state.log.push({ round: state.round, turn: state.turns, ...entry });
}

/* ------------------------------------------------------------------ */
/* Создание боя                                                        */
/* ------------------------------------------------------------------ */

function makeFighter(side: Side, cardId: string, index: number, rules: RulesVersion): FighterState {
  const card = cardOf(cardId, rules);
  return {
    uid: `${side}-${index}`,
    side,
    cardId: card.id,
    name: card.name,
    characterName: card.characterName,
    maxHp: card.hp,
    hp: card.hp,
    shield: 0,
    baseAtk: card.atk,
    baseSpd: card.spd,
    alive: true,
    defending: false,
    effects: [],
    turnsTaken: 0,
    cooldownReadyTurn: 0,
    stats: { damageDealt: 0, damageTaken: 0, healing: 0, shielding: 0, kills: 0, deaths: 0 },
  };
}

function assertTeam(cards: readonly string[]): void {
  if (cards.length !== TEAM_SIZE) {
    throw new BattleRuleError("invalid-team", `В команде ${cards.length} карт, нужно ${TEAM_SIZE}`);
  }
  const versions = new Map<string, number>();
  for (const cardId of cards) {
    const card = cardOf(cardId);
    const used = (versions.get(card.characterId) ?? 0) + 1;
    if (used > MAX_VERSIONS_PER_CHARACTER) {
      throw new BattleRuleError(
        "invalid-team",
        `Не более ${MAX_VERSIONS_PER_CHARACTER} версий одного персонажа (${card.characterName})`,
      );
    }
    versions.set(card.characterId, used);
  }
}

export type CreateBattleInput = {
  rules?: RulesVersion;
  seed: string;
  teamA: readonly string[];
  teamB: readonly string[];
};

export function createBattle(input: CreateBattleInput): BattleState {
  if (!input.seed) throw new BattleRuleError("invalid-team", "Бой нельзя создать без seed");
  assertTeam(input.teamA);
  assertTeam(input.teamB);

  const state: BattleState = {
    rules: input.rules ?? CURRENT_RULES,
    seed: input.seed,
    rngState: hashSeed(input.seed),
    round: 0,
    maxRounds: MAX_ROUNDS,
    order: [],
    orderIndex: 0,
    fighters: {},
    activeUid: null,
    od: 0,
    usedAbilities: [],
    status: "active",
    winner: null,
    endedBy: null,
    turns: 0,
    log: [],
  };

  input.teamA.forEach((cardId, index) => {
    const fighter = makeFighter(0, cardId, index, state.rules);
    state.fighters[fighter.uid] = fighter;
  });
  input.teamB.forEach((cardId, index) => {
    const fighter = makeFighter(1, cardId, index, state.rules);
    state.fighters[fighter.uid] = fighter;
  });

  startRound(state);
  return state;
}

/* ------------------------------------------------------------------ */
/* Раунды и ходы                                                       */
/* ------------------------------------------------------------------ */

function computeOrder(state: BattleState): string[] {
  const alive = Object.values(state.fighters).filter((fighter) => fighter.alive);
  const sorted = [...alive].sort((left, right) => effectiveSpd(right) - effectiveSpd(left));
  const result: FighterState[] = [];
  let index = 0;
  while (index < sorted.length) {
    let end = index;
    const spd = effectiveSpd(sorted[index] as FighterState);
    while (end + 1 < sorted.length && effectiveSpd(sorted[end + 1] as FighterState) === spd) end += 1;
    const group = sorted.slice(index, end + 1);
    for (let cursor = group.length - 1; cursor > 0; cursor -= 1) {
      const swap = Math.floor(nextRandom(state) * (cursor + 1));
      const left = group[cursor] as FighterState;
      group[cursor] = group[swap] as FighterState;
      group[swap] = left;
    }
    result.push(...group);
    index = end + 1;
  }
  return result.map((fighter) => fighter.uid);
}

function startRound(state: BattleState): void {
  state.round += 1;
  if (state.round > state.maxRounds) {
    finishByRounds(state);
    return;
  }
  state.order = computeOrder(state);
  state.orderIndex = 0;
  log(state, {
    type: "round-start",
    note: state.order.join(","),
  });
  advance(state);
}

function advance(state: BattleState): void {
  while (state.status === "active") {
    if (state.orderIndex >= state.order.length) {
      if (state.round >= state.maxRounds) {
        finishByRounds(state);
        return;
      }
      startRound(state);
      return;
    }
    const uid = state.order[state.orderIndex] as string;
    const fighter = state.fighters[uid];
    if (!fighter || !fighter.alive) {
      state.orderIndex += 1;
      continue;
    }
    beginTurn(state, fighter);
    return;
  }
}

function beginTurn(state: BattleState, fighter: FighterState): void {
  state.turns += 1;
  fighter.turnsTaken += 1;
  state.activeUid = fighter.uid;
  state.od = 0;
  state.usedAbilities = [];
  log(state, { type: "turn-start", actor: fighter.uid });

  // 1. Проверка жизни.
  if (!fighter.alive || fighter.hp <= 0) {
    if (fighter.alive) killFighter(state, fighter);
    finishTurn(state, { skipped: true });
    return;
  }

  // 2. Горение: 2 прямого урона, игнорирует защиту и щит.
  const burn = effectOf(fighter, "burn");
  if (burn) {
    applyDirectDamage(state, fighter, burn.value, "burn");
    if (!fighter.alive) {
      finishTurn(state, { skipped: true });
      return;
    }
  }

  // 3. Яд: 1 урон за стак, игнорирует защиту и щит.
  const poison = effectOf(fighter, "poison");
  if (poison) {
    applyDirectDamage(state, fighter, poison.value, "poison");
    if (!fighter.alive) {
      finishTurn(state, { skipped: true });
      return;
    }
  }

  // 4. Регенерация: +3 HP, не выше максимума.
  const regen = effectOf(fighter, "regen");
  if (regen) healFighter(state, fighter, regen.value, "regen");

  // 5. Эффективные ATK/SPD пересчитываются функциями effectiveAtk/effectiveSpd.

  // 6. Два очка действия.
  state.od = OD_PER_TURN;
}

/**
 * Завершение хода. `skipped` — ход потерян из-за смерти в начале хода:
 * эффекты уже сняты смертью, длительности не тикают.
 */
function finishTurn(state: BattleState, options: { skipped?: boolean } = {}): void {
  const fighter = activeFighter(state);
  if (fighter && fighter.alive && !options.skipped) {
    tickEffects(fighter);
  }
  log(state, { type: "turn-end", actor: fighter?.uid });
  state.activeUid = null;
  state.od = 0;
  state.usedAbilities = [];
  state.orderIndex += 1;
  advance(state);
}

function tickEffects(fighter: FighterState): void {
  const keep: ActiveEffect[] = [];
  for (const effect of fighter.effects) {
    if (effect.appliedOnOwnTurn) {
      effect.appliedOnOwnTurn = false;
      keep.push(effect);
      continue;
    }
    effect.turns -= 1;
    if (effect.turns > 0) keep.push(effect);
  }
  fighter.effects = keep;
}

/* ------------------------------------------------------------------ */
/* Урон, лечение, щиты, смерть                                         */
/* ------------------------------------------------------------------ */

function applyDirectDamage(state: BattleState, target: FighterState, amount: number, effect: EffectId): void {
  if (!target.alive || amount <= 0) return;
  target.hp = Math.max(0, target.hp - amount);
  target.stats.damageTaken += amount;
  log(state, { type: "damage", target: target.uid, amount, effect, note: "direct" });
  if (target.hp <= 0) killFighter(state, target);
}

export type HitResult = { damage: number; absorbed: number; toHp: number; defenseApplied: boolean };

/**
 * Попадание по цели: сначала защита (−30 %, снимается), затем щит, затем HP.
 * Смерть обрабатывается вызывающим кодом — массовый урон должен быть
 * одновременным.
 */
function hitTarget(target: FighterState, raw: number): HitResult {
  let amount = Math.max(0, raw);
  const defenseApplied = target.defending;
  if (defenseApplied) {
    amount = Math.ceil(amount * (1 - DEFENSE_REDUCTION));
    target.defending = false;
  }
  const absorbed = Math.min(target.shield, amount);
  if (absorbed > 0) target.shield -= absorbed;
  const toHp = Math.min(target.hp, amount - absorbed);
  target.hp -= toHp;
  target.stats.damageTaken += amount;
  return { damage: amount, absorbed, toHp, defenseApplied };
}

function collectDeaths(state: BattleState, targets: readonly FighterState[], source: FighterState | null): void {
  for (const target of targets) {
    if (target.alive && target.hp <= 0) {
      if (source) source.stats.kills += 1;
      killFighter(state, target);
    }
  }
}

function killFighter(state: BattleState, fighter: FighterState): void {
  if (!fighter.alive) return;
  fighter.alive = false;
  fighter.hp = 0;
  fighter.shield = 0;
  fighter.effects = [];
  fighter.defending = false;
  fighter.stats.deaths = 1;
  log(state, { type: "death", target: fighter.uid });
  checkBattleEnd(state);
}

function checkBattleEnd(state: BattleState): void {
  if (state.status === "finished") return;
  const aliveA = aliveFighters(state, 0).length;
  const aliveB = aliveFighters(state, 1).length;
  if (aliveA > 0 && aliveB > 0) return;
  state.status = "finished";
  state.endedBy = "wipe";
  state.winner = aliveA === 0 && aliveB === 0 ? "draw" : aliveA === 0 ? 1 : 0;
  state.activeUid = null;
  state.od = 0;
  log(state, { type: "battle-end", note: String(state.winner) });
}

function finishByRounds(state: BattleState): void {
  if (state.status === "finished") return;
  const [hpA, hpB] = [totalHp(state, 0), totalHp(state, 1)];
  state.status = "finished";
  state.endedBy = "rounds";
  state.winner = hpA === hpB ? "draw" : hpA > hpB ? 0 : 1;
  state.activeUid = null;
  state.od = 0;
  log(state, { type: "battle-end", note: `rounds:${hpA}-${hpB}` });
}

function totalHp(state: BattleState, side: Side): number {
  return aliveFighters(state, side).reduce((sum, fighter) => sum + fighter.hp, 0);
}

function healFighter(state: BattleState, target: FighterState, amount: number, note: string): void {
  if (!target.alive || amount <= 0) return;
  const healed = Math.min(target.maxHp - target.hp, amount);
  if (healed <= 0) return;
  target.hp += healed;
  target.stats.healing += healed;
  log(state, { type: "heal", target: target.uid, amount: healed, note });
}

function giveShield(state: BattleState, target: FighterState, amount: number): void {
  if (!target.alive || amount <= 0) return;
  // Щит заменяется только строго большим значением; при равном — не обновляется.
  if (amount <= target.shield) {
    log(state, { type: "shield", target: target.uid, amount: 0, note: "not-replaced" });
    return;
  }
  const gained = amount - target.shield;
  target.shield = amount;
  target.stats.shielding += gained;
  log(state, { type: "shield", target: target.uid, amount: gained });
}

/* ------------------------------------------------------------------ */
/* Эффекты                                                             */
/* ------------------------------------------------------------------ */

function addEffect(
  state: BattleState,
  target: FighterState,
  id: EffectId,
  value: number,
  appliedOnOwnTurn: boolean,
): void {
  if (!target.alive) return;
  const existing = effectOf(target, id);
  if (id === "poison") {
    const stacks = existing ? Math.min(POISON_MAX_STACKS, existing.value + 1) : 1;
    if (existing) {
      existing.value = stacks;
      existing.turns = EFFECT_TURNS;
      existing.appliedOnOwnTurn = appliedOnOwnTurn;
    } else {
      target.effects.push({ id, value: stacks, turns: EFFECT_TURNS, appliedOnOwnTurn });
    }
    log(state, { type: "effect", target: target.uid, effect: id, amount: stacks });
    return;
  }
  if (existing) {
    existing.value = value;
    existing.turns = EFFECT_TURNS;
    existing.appliedOnOwnTurn = appliedOnOwnTurn;
  } else {
    target.effects.push({ id, value, turns: EFFECT_TURNS, appliedOnOwnTurn });
  }
  log(state, { type: "effect", target: target.uid, effect: id, amount: value });
}

/* ------------------------------------------------------------------ */
/* Цели                                                                */
/* ------------------------------------------------------------------ */

function singleTargetKind(step: Step): "enemy" | "ally" | null {
  if (step.target === "enemy") return "enemy";
  if (step.target === "ally") return "ally";
  return null;
}

export function abilityTargetKind(ability: AbilityData): "enemy" | "ally" | "pair" | null {
  const ally = ability.steps.some(step => step.target === "ally");
  if (ability.steps.some(step => step.target === "enemy")) return ally ? "pair" : "enemy";
  return ally ? "ally" : null;
}

function resolveTargets(
  state: BattleState,
  actor: FighterState,
  kind: TargetKind,
  targetUid: string | undefined,
): FighterState[] {
  switch (kind) {
    case "self":
      return [actor];
    case "enemy": {
      if (!targetUid) throw new BattleRuleError("invalid-target", "Нужна цель-противник");
      const target = state.fighters[targetUid];
      if (!target || !target.alive || target.side === actor.side) {
        throw new BattleRuleError("invalid-target", "Цель должна быть живым противником");
      }
      return [target];
    }
    case "enemies":
      return aliveFighters(state, opponentSide(actor.side));
    case "ally": {
      if (!targetUid) throw new BattleRuleError("invalid-target", "Нужна цель-союзник");
      const target = state.fighters[targetUid];
      if (!target || !target.alive || target.side !== actor.side) {
        throw new BattleRuleError("invalid-target", "Цель должна быть живым союзником");
      }
      return [target];
    }
    case "allies":
      // G1: «все живые союзники» включает самого применяющего.
      return aliveFighters(state, actor.side);
  }
}

/* ------------------------------------------------------------------ */
/* Выполнение шагов                                                    */
/* ------------------------------------------------------------------ */

function executeSteps(
  state: BattleState,
  actor: FighterState,
  steps: readonly Step[],
  action: Extract<BattleAction, { kind: "ability" }>,
): void {
  for (const step of steps) {
    const targetUid = step.target === "ally" ? action.allyTarget ?? action.target : action.target;
    if (state.status === "finished") return;
    // applyAction уже проверил цель. После её гибели пропускаем только адресованные ей шаги.
    if (singleTargetKind(step) && targetUid && state.fighters[targetUid]?.alive === false) continue;
    if (step.kind === "damage") {
      const targets = resolveTargets(state, actor, step.target, targetUid);
      applyMassDamage(state, actor, targets, step.value);
      continue;
    }
    if (step.kind === "heal" || step.kind === "shield") {
      const targets = resolveTargets(state, actor, step.target, targetUid);
      for (const target of targets) {
        if (step.kind === "heal") healFighter(state, target, step.value, "ability");
        else giveShield(state, target, step.value);
      }
      continue;
    }
    const effectId = step.kind as EffectId;
    const targets = resolveTargets(state, actor, step.target, targetUid);
    const appliedOnOwnTurn = actor.uid === state.activeUid;
    for (const target of targets) {
      addEffect(state, target, effectId, step.value, appliedOnOwnTurn && target.uid === actor.uid);
    }
  }
}

/**
 * Массовый урон: сначала считаем попадания по всем целям, затем применяем.
 * Смерти фиксируются одновременно — обе команды могут выбыть в один момент.
 */
function applyMassDamage(
  state: BattleState,
  actor: FighterState,
  targets: readonly FighterState[],
  value: number,
): void {
  const planned = targets.map((target) => ({ target, raw: value }));
  for (const entry of planned) {
    const result = hitTarget(entry.target, entry.raw);
    actor.stats.damageDealt += result.damage;
    log(state, {
      type: "damage",
      actor: actor.uid,
      target: entry.target.uid,
      amount: result.damage,
      note: result.absorbed > 0 ? `shield:${result.absorbed}` : undefined,
    });
  }
  collectDeaths(
    state,
    planned.map((entry) => entry.target),
    actor,
  );
}

/* ------------------------------------------------------------------ */
/* Проверки доступности действий                                       */
/* ------------------------------------------------------------------ */

export function abilityReady(fighter: FighterState): boolean {
  return fighter.turnsTaken >= fighter.cooldownReadyTurn;
}

export function abilityState(state: BattleState, fighter: FighterState): AvailableAbility {
  const card = cardOf(fighter.cardId, state.rules);
  const ability = card.ability;
  const kind = abilityTargetKind(ability);
  const odEnough = state.activeUid === fighter.uid && state.od >= ability.cost;
  const ready = abilityReady(fighter);
  const used = state.usedAbilities.includes(card.id);
  let reason: string | null = null;
  if (!fighter.alive) reason = "мёртв";
  else if (used) reason = "уже использована в этом ходу";
  else if (!ready) reason = `перезарядка до хода ${fighter.cooldownReadyTurn}`;
  else if (!odEnough) reason = "недостаточно ОД";
  else if ((kind === "enemy" || kind === "pair") && aliveFighters(state, opponentSide(fighter.side)).length === 0) reason = "нет живых противников";
  else if (kind === "ally" && aliveFighters(state, fighter.side).length === 0) reason = "нет живых союзников";
  return {
    cardId: card.id,
    cost: ability.cost,
    cooldown: ability.cooldown,
    category: ability.category,
    ready,
    usable: reason === null,
    reason,
    requiresTarget: kind !== null,
  };
}

export function canAttack(state: BattleState, fighter: FighterState): boolean {
  return (
    state.activeUid === fighter.uid &&
    state.od >= 1 &&
    fighter.alive &&
    aliveFighters(state, opponentSide(fighter.side)).length > 0
  );
}

export function legalTargets(state: BattleState, fighter: FighterState, kind: "enemy" | "ally"): FighterState[] {
  return aliveFighters(state, kind === "enemy" ? opponentSide(fighter.side) : fighter.side);
}

/* ------------------------------------------------------------------ */
/* Применение действий                                                 */
/* ------------------------------------------------------------------ */

function assertCanAct(state: BattleState, uid: string): FighterState {
  if (state.status !== "active") throw new BattleRuleError("battle-finished", "Бой завершён");
  const fighter = state.fighters[uid];
  if (!fighter) throw new BattleRuleError("not-active", "Нет такого персонажа");
  if (state.activeUid !== uid) throw new BattleRuleError("not-active", "Сейчас ходит другой персонаж");
  if (!fighter.alive) throw new BattleRuleError("not-active", "Персонаж выбыл");
  return fighter;
}

export function applyAction(state: BattleState, uid: string, action: BattleAction): BattleState {
  const actor = assertCanAct(state, uid);
  if ("allyTarget" in action && action.kind !== "ability") {
    throw new BattleRuleError("invalid-target", "Лишняя цель");
  }

  switch (action.kind) {
    case "attack": {
      if (state.od < 1) throw new BattleRuleError("insufficient-od", "Обычная атака стоит 1 ОД");
      const target = state.fighters[action.target];
      if (!target || !target.alive || target.side === actor.side) {
        throw new BattleRuleError("invalid-target", "Цель должна быть живым противником");
      }
      state.od -= 1;
      log(state, { type: "action", actor: uid, note: `attack:${target.uid}` });
      applyMassDamage(state, actor, [target], basicDamage(effectiveAtk(actor), state.rules));
      break;
    }
    case "ability": {
      const card = cardOf(actor.cardId, state.rules);
      const ability = card.ability;
      const stateInfo = abilityState(state, actor);
      if (state.usedAbilities.includes(card.id)) {
        throw new BattleRuleError("already-used", "Одну способность нельзя использовать дважды за ход");
      }
      if (!stateInfo.ready) throw new BattleRuleError("on-cooldown", stateInfo.reason ?? "перезарядка");
      if (state.od < ability.cost) throw new BattleRuleError("insufficient-od", "Недостаточно ОД");
      const kind = abilityTargetKind(ability);
      if ((kind === "enemy" || kind === "pair") && aliveFighters(state, opponentSide(actor.side)).length === 0) {
        throw new BattleRuleError("no-targets", "Нет живых противников");
      }
      if (kind === "ally" && aliveFighters(state, actor.side).length === 0) {
        throw new BattleRuleError("no-targets", "Нет живых союзников");
      }
      // Цель проверяется до списания ОД и запуска КД: недоступная цель не стоит хода.
      if (kind === "pair") {
        if (typeof action.allyTarget !== "string" || typeof action.target !== "string" ||
            Object.keys(action).some(key => !["kind", "target", "allyTarget"].includes(key))) {
          throw new BattleRuleError("invalid-target", "Нужны союзник и противник");
        }
        resolveTargets(state, actor, "ally", action.allyTarget);
        resolveTargets(state, actor, "enemy", action.target);
      } else {
        if (action.allyTarget !== undefined) throw new BattleRuleError("invalid-target", "Лишняя цель");
        if (kind !== null) resolveTargets(state, actor, kind, action.target);
      }
      state.od -= ability.cost;
      state.usedAbilities.push(card.id);
      actor.cooldownReadyTurn = actor.turnsTaken + ability.cooldown + 1;
      log(state, {
        type: "action",
        actor: uid,
        note: `ability:${card.id}${action.target ? `:${action.target}` : ""}`,
      });
      executeSteps(state, actor, ability.steps, action);
      break;
    }
    case "defend": {
      if (state.od < 1) throw new BattleRuleError("insufficient-od", "Защита стоит 1 ОД");
      state.od -= 1;
      actor.defending = true;
      log(state, { type: "action", actor: uid, note: "defend" });
      break;
    }
    case "pass": {
      log(state, { type: "action", actor: uid, note: "pass" });
      state.od = 0;
      break;
    }
  }

  if (state.status === "finished") return state;

  if (state.od <= 0) {
    finishTurn(state);
  }
  return state;
}

/* ------------------------------------------------------------------ */
/* Сводка                                                              */
/* ------------------------------------------------------------------ */

export function summary(state: BattleState): BattleSummary {
  const deaths = Object.values(state.fighters).reduce((sum, fighter) => sum + fighter.stats.deaths, 0);
  return {
    winner: state.winner,
    rounds: state.round,
    endedBy: state.endedBy,
    hpLeft: [totalHp(state, 0), totalHp(state, 1)],
    deaths,
  };
}
