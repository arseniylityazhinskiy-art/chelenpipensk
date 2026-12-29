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
  aliveFighters,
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

/**
 * Выбирает одно действие для указанного персонажа. Функция никогда не
 * возвращает нелегальное действие: при отсутствии вариантов — «пропуск».
 */
export function chooseAiAction(state: BattleState, uid: string): BattleAction {
  const fighter = state.fighters[uid];
  if (!fighter || !fighter.alive || state.activeUid !== uid) return { kind: "pass" };

  const enemies = aliveFighters(state, fighter.side === 0 ? 1 : 0);
  const allies = aliveFighters(state, fighter.side);
  const info = abilityState(state, fighter);
  const card = cardOf(fighter.cardId);

  if (info.usable) {
    if (abilityTargetKind(card.ability) === "pair") {
      const ally = lowestHp(allies);
      const enemy = strongest(enemies);
      if (ally && enemy) return { kind: "ability", allyTarget: ally.uid, target: enemy.uid };
    }
    const damage = damageValue(card.ability.steps);
    const support = allySupportValue(card.ability.steps);
    const debuff = enemyEffectValue(card.ability.steps);
    const wounded = allies.some((ally) => ally.hp < ally.maxHp);
    const targetKind = card.ability.steps.find((step) => step.target === "enemy" || step.target === "ally")?.target;

    if (support > 0 && (wounded || support >= 6)) {
      const target = lowestHp(allies);
      if (target) {
        if (!targetKind) return { kind: "ability" };
        const targetUid = targetKind === "enemy" ? strongest(enemies)?.uid : target.uid;
        if (targetUid) return { kind: "ability", target: targetUid };
      }
    }

    if ((damage > 0 || debuff > 0) && (damage >= effectiveAtk(fighter) || debuff >= 3)) {
      const target = strongest(enemies);
      if (target) return { kind: "ability", target: target.uid };
    }
  }

  if (state.od >= 1) {
    const target = lowestHp(legalTargets(state, fighter, "enemy"));
    if (target) return { kind: "attack", target: target.uid };
    // Живых врагов нет — бой должен был закончиться, но действие обязано быть легальным.
    return { kind: "pass" };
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
