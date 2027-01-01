import { describe, expect, it } from "vitest";
import {
  abilityTargetKind,
  applyAction,
  cardOf,
  createBattle,
  legalTargets,
  type BattleAction,
  type BattleState,
} from "@/lib/battle/v11";
import { replayBattle, type StoredAction } from "@/lib/battle/v11/session";

/**
 * Последовательность действий внутри хода v1.1.
 *
 * Сервис записывает в `battle_actions` строку на каждое действие: `turn_no` —
 * это порядковый номер действия в журнале, а не номер хода персонажа. Ход
 * персонажа и его ОД живут внутри движка (`state.turns`, `turnsTaken`, `od`),
 * поэтому два действия одного хода не «продлевают» ход, не сбрасывают КД и не
 * ускоряют тик эффектов. Тест фиксирует это поведение и равенство replay.
 */

const SEED = "5e".repeat(32);
const PLAYER_TEAM = ["C001", "C006", "C011"];
const OPPONENT_TEAM = ["C016", "C031", "C012"];
const C005_TEAM = ["C005", "C006", "C011"];

type Journal = StoredAction[];

function setup(teamA: string[] = PLAYER_TEAM) {
  const state = createBattle({ rules: 2, seed: SEED, teamA, teamB: OPPONENT_TEAM });
  const journal: Journal = [];
  return { state, journal, teamA };
}

function act(state: BattleState, journal: Journal, uid: string, action: BattleAction): void {
  applyAction(state, uid, action);
  journal.push({ uid, action });
}

function active(state: BattleState): string {
  const uid = state.activeUid;
  if (!uid) throw new Error("Нет активного бойца");
  return uid;
}

function enemyOf(state: BattleState, uid: string): string {
  const actor = state.fighters[uid];
  const enemy = Object.values(state.fighters).find((fighter) => fighter.alive && fighter.side !== actor?.side);
  if (!enemy) throw new Error("Нет живого противника");
  return enemy.uid;
}

function abilityAction(state: BattleState, uid: string): BattleAction {
  const kind = abilityTargetKind(cardOf(state.fighters[uid]!.cardId, state.rules).ability);
  if (kind === "pair") return { kind: "ability", allyTarget: uid, target: enemyOf(state, uid) };
  if (kind === null) return { kind: "ability" };
  const target = legalTargets(state, state.fighters[uid]!, kind)[0];
  if (!target) throw new Error("Нет цели для способности");
  return { kind: "ability", target: target.uid };
}

/** Пропускает ходы, пока не начнётся ход нужного бойца. */
function advanceTo(state: BattleState, journal: Journal, uid: string): void {
  for (let guard = 0; guard < 30 && state.status === "active" && state.activeUid !== uid; guard += 1) {
    act(state, journal, active(state), { kind: "pass" });
  }
  expect(state.activeUid).toBe(uid);
}

function replayOf(state: BattleState, journal: Journal, teamA: string[]): void {
  const replay = replayBattle({ rules: 2, seed: SEED, teamA, teamB: OPPONENT_TEAM, actions: journal });
  expect(replay.problem).toBeNull();
  expect(replay.state).toEqual(state);
}

describe("несколько действий одного хода", () => {
  it("атака + атака: два действия, один ход, ОД 2 → 1 → 0", () => {
    const { state, journal, teamA } = setup();
    const uid = active(state);
    const turnsBefore = state.turns;
    const target = enemyOf(state, uid);

    act(state, journal, uid, { kind: "attack", target });
    expect(state.activeUid).toBe(uid);
    expect(state.od).toBe(1);
    expect(state.turns).toBe(turnsBefore);
    expect(journal).toHaveLength(1);

    act(state, journal, uid, { kind: "attack", target });
    // Ход закрыт: ОД сброшены, следующий боец уже начал свой ход с 2 ОД.
    expect(state.od).toBe(2);
    expect(state.activeUid).not.toBe(uid);
    expect(() => applyAction(state, uid, { kind: "pass" })).toThrow();
    expect(state.fighters[uid]!.turnsTaken).toBe(1);
    expect(state.turns).toBe(turnsBefore + 1);
    expect(journal).toHaveLength(2);

    replayOf(state, journal, teamA);
  });

  it("атака + способность за 1 ОД: способность закрывает ход, КД считается по своим ходам", () => {
    const { state, journal, teamA } = setup();
    const uid = active(state);
    const actor = state.fighters[uid]!;
    const card = cardOf(actor.cardId, state.rules);
    expect(card.ability.cost).toBe(1);

    act(state, journal, uid, { kind: "attack", target: enemyOf(state, uid) });
    expect(state.od).toBe(1);
    expect(state.activeUid).toBe(uid);

    act(state, journal, uid, abilityAction(state, uid));
    expect(state.od).toBe(2);
    expect(state.activeUid).not.toBe(uid);
    expect(() => applyAction(state, uid, { kind: "pass" })).toThrow();
    expect(actor.turnsTaken).toBe(1);
    expect(actor.cooldownReadyTurn).toBe(1 + card.ability.cooldown + 1);

    replayOf(state, journal, teamA);
  });

  it("способность за 2 ОД занимает весь ход одним действием", () => {
    const { state, journal, teamA } = setup(C005_TEAM);
    const uid = Object.values(state.fighters).find(
      (fighter) => fighter.side === 0 && cardOf(fighter.cardId).id === "C005",
    )!.uid;
    advanceTo(state, journal, uid);
    expect(state.od).toBe(2);

    const card = cardOf(state.fighters[uid]!.cardId, state.rules);
    expect(card.ability.cost).toBe(2);
    act(state, journal, uid, abilityAction(state, uid));

    expect(state.od).toBe(2);
    expect(state.activeUid).not.toBe(uid);
    expect(() => applyAction(state, uid, { kind: "pass" })).toThrow();
    expect(state.fighters[uid]!.turnsTaken).toBe(1);
    expect(state.fighters[uid]!.cooldownReadyTurn).toBe(1 + card.ability.cooldown + 1);

    replayOf(state, journal, teamA);
  });

  it("пропуск завершает ход сразу и не трогает КД", () => {
    const { state, journal, teamA } = setup();
    const uid = active(state);
    const actor = state.fighters[uid]!;
    const cooldownBefore = actor.cooldownReadyTurn;

    act(state, journal, uid, { kind: "pass" });
    expect(state.od).toBe(2);
    expect(state.activeUid).not.toBe(uid);
    expect(() => applyAction(state, uid, { kind: "pass" })).toThrow();
    expect(actor.cooldownReadyTurn).toBe(cooldownBefore);
    expect(actor.turnsTaken).toBe(1);

    replayOf(state, journal, teamA);
  });

  it("длительность эффектов тикает по собственным ходам, а не по действиям", () => {
    const { state, journal, teamA } = setup(C005_TEAM);
    const uid = Object.values(state.fighters).find(
      (fighter) => fighter.side === 0 && cardOf(fighter.cardId).id === "C005",
    )!.uid;
    advanceTo(state, journal, uid);

    act(state, journal, uid, abilityAction(state, uid));

    // C005 даёт SPD +2 своим на 2 хода. Ход кастера только что закончился:
    // эффект наложен в свой ход, поэтому ещё не тикнул.
    const buffed = state.fighters[uid]!.effects.find((effect) => effect.id === "spdup");
    expect(buffed).toBeDefined();
    expect(buffed?.turns).toBe(2);

    // Следующий собственный ход C005: конец хода уменьшает длительность до 1.
    advanceTo(state, journal, uid);
    act(state, journal, uid, { kind: "pass" });
    expect(state.fighters[uid]!.effects.find((effect) => effect.id === "spdup")?.turns).toBe(1);

    // Ещё один собственный ход: эффект истекает.
    advanceTo(state, journal, uid);
    act(state, journal, uid, { kind: "pass" });
    expect(state.fighters[uid]!.effects.find((effect) => effect.id === "spdup")).toBeUndefined();

    replayOf(state, journal, teamA);
  });
});
