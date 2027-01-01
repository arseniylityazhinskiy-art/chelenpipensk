/**
 * Простой серверный ИИ для PvE (v1.1).
 *
 * Правила Freeze §2: в PvE противник действует по тем же правилам, что и игрок.
 * Значит, ИИ обязан выбирать только легальные действия из доступных ему ОД,
 * способностей и целей. Конкретная эвристика — техническое решение, а не
 * игровое правило: она не меняет правила боя и не добавляет механик.
 */
import {
  abilityState,
  abilityTargetKind,
  applyAction,
  canAttack,
  cardOf,
  effectiveAtk,
  legalTargets,
} from "./engine";
import type { BattleAction, BattleState, FighterState, Step } from "./types";

function lowestHp(fighters: readonly FighterState[]): FighterState | undefined {
  return [...fighters].sort((left, right) => left.hp - right.hp)[0];
}

function strongest(fighters: readonly FighterState[]): FighterState | undefined {
  return [...fighters].sort((left, right) => effectiveAtk(right) - effectiveAtk(left))[0];
}

function damageValue(steps: readonly Step[]): number {
  return steps.reduce((sum, step) => (step.kind === "damage" ? sum + step.value : sum), 0);
}

function allySupportValue(steps: readonly Step[]): number {
  return steps.reduce((sum, step) => {
    if (step.kind === "heal") return sum + step.value;
    if (step.kind === "shield") return sum + step.value;
    if (step.kind === "regen") return sum + step.value * 2;
    if (step.kind === "atkup" || step.kind === "spdup") return sum + 3;
    return sum;
  }, 0);
}

function enemyEffectValue(steps: readonly Step[]): number {
  return steps.reduce((sum, step) => {
    if (step.kind === "burn") return sum + 4;
    if (step.kind === "poison") return sum + 2;
    if (step.kind === "weaken" || step.kind === "slow") return sum + 3;
    return sum;
  }, 0);
}

// Independent deterministic draws. Never advance the engine's initiative RNG.
function roll(state: BattleState, actor: FighterState, purpose: string) {
  const key = [state.seed, "ai", actor.uid, state.round, actor.turnsTaken, state.od, purpose].join(":");
  let hash = 2166136261;
  for (let i = 0; i < key.length; i++) hash = Math.imul(hash ^ key.charCodeAt(i), 16777619);
  hash = Math.imul(hash ^ (hash >>> 16), 0x7feb352d);
  hash = Math.imul(hash ^ (hash >>> 15), 0x846ca68b);
  return ((hash ^ (hash >>> 16)) >>> 0) / 4294967296;
}

export function chooseAiAction(state: BattleState, uid: string): BattleAction {
  const fighter = state.fighters[uid];
  if (!fighter || !fighter.alive || state.activeUid !== uid) return { kind: "pass" };

  const enemies = legalTargets(state, fighter, "enemy");
  const allies = legalTargets(state, fighter, "ally");
  const { ability } = cardOf(fighter.cardId, state.rules);
  const random = (purpose: string) => roll(state, fighter, purpose);
  const enemy = (priority: typeof lowestHp) => random("focus") < 0.45
    ? priority(enemies) : enemies[Math.floor(random("target") * enemies.length)];

  if (abilityState(state, fighter).usable && random("skill") < 0.8) {
    const kind = abilityTargetKind(ability);
    const damage = damageValue(ability.steps);
    const support = allySupportValue(ability.steps);
    const wounded = allies.filter(ally => ally.hp < ally.maxHp);
    const useful = (damage > 0 && damage >= effectiveAtk(fighter)) || enemyEffectValue(ability.steps) >= 3 ||
      (support > 0 && (wounded.length > 0 || (support >= 6 &&
        ability.steps.some(step => step.kind !== "heal" && step.kind !== "regen"))));
    if (kind === "pair" || useful) {
      if (!kind) return { kind: "ability" };
      const ally = lowestHp(wounded.length ? wounded : allies);
      const target = kind === "ally" ? ally : enemy(strongest);
      if (target && kind === "pair" && ally) return { kind: "ability", target: target.uid, allyTarget: ally.uid };
      if (target && kind !== "pair") return { kind: "ability", target: target.uid };
    }
  }

  if (canAttack(state, fighter)) {
    const target = enemy(lowestHp);
    if (target) {
      if (state.od === 1 && !fighter.defending && fighter.hp < fighter.maxHp * 0.8 &&
          target.hp > effectiveAtk(fighter) && random("guard") < 0.3) return { kind: "defend" };
      return { kind: "attack", target: target.uid };
    }
  }

  return { kind: "pass" };
}

/**
 * Делает один ход ИИ: пока есть ОД и бой идёт, выполняет выбранные действия.
 * Возвращает число выполненных действий.
 */
export function playAiTurn(state: BattleState, uid: string): number {
  let actions = 0;
  let guard = 0;
  while (state.status === "active" && state.activeUid === uid && guard < 8) {
    const action = chooseAiAction(state, uid);
    applyAction(state, uid, action);
    actions += 1;
    guard += 1;
    if (action.kind === "pass") break;
  }
  return actions;
}
