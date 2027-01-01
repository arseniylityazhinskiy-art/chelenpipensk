/**
 * Воспроизведение боя v1.1 из seed и журнала действий.
 *
 * Движок детерминирован: одинаковые seed, составы и последовательность действий
 * дают одинаковое состояние. Это единственный способ восстановить партию после
 * перезагрузки — «живой» объект боя в базе не хранится.
 */
import { applyAction, createBattle } from "./engine";
import type { BattleAction, BattleState } from "./types";

export type StoredAction = {
  /** Кто действовал (uid вида «0-1»). */
  uid: string;
  action: BattleAction;
};

export type ReplayResult = {
  state: BattleState;
  /** Сколько действий журнала удалось применить. */
  applied: number;
  /** Первое действие, которое движок отклонил (если было). */
  problem: { index: number; action: StoredAction; message: string } | null;
};

export type ReplayInput = {
  rules?: import("./cards").RulesVersion;
  seed: string;
  teamA: readonly string[];
  teamB: readonly string[];
  actions: readonly StoredAction[];
};

export function replayBattle(input: ReplayInput): ReplayResult {
  const state = createBattle({ rules: input.rules, seed: input.seed, teamA: input.teamA, teamB: input.teamB });
  let applied = 0;
  for (let index = 0; index < input.actions.length; index += 1) {
    const stored = input.actions[index] as StoredAction;
    try {
      applyAction(state, stored.uid, stored.action);
    } catch (error) {
      return {
        state,
        applied,
        problem: {
          index,
          action: stored,
          message: error instanceof Error ? error.message : "действие отклонено",
        },
      };
    }
    applied += 1;
  }
  return { state, applied, problem: null };
}
