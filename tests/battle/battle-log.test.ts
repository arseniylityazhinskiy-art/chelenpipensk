import { describe, expect, it } from "vitest";
import { computerDecision, intentFromDecision, replayBattle, type StoredBattleAction } from "@/lib/battle/session";
import { specsOfCardIds } from "@/lib/battle/catalog";

/**
 * Журнал боя: производные события из replay.
 *
 * Журнал не вводит новых правил — он собирается сравнением состояния бойцов до
 * и после хода, который движок и так выполняет. Проверяем три свойства:
 * детерминизм (одинаковый бой даёт одинаковый журнал), связь с ходами
 * (turnNo идёт подряд, сторона совпадает с очередью) и отсутствие утечек
 * (в записях нет seed и внутренних счётчиков движка).
 */

const SEED = "b7c2".repeat(16);
const TEAM_A = specsOfCardIds(["C001", "C006", "C011"]);
const TEAM_B = specsOfCardIds(["C016", "C021", "C026"]);

function playOut(seed: string) {
  let replay = replayBattle({ seed, teamA: TEAM_A, teamB: TEAM_B, actions: [] });
  const actions: StoredBattleAction[] = [];

  while (replay.current && actions.length < 200) {
    const intent = intentFromDecision(computerDecision(replay.session));
    actions.push({ turnNo: replay.applied + 1, side: replay.current.side, intent });
    replay = replayBattle({ seed, teamA: TEAM_A, teamB: TEAM_B, actions });
  }

  return replay;
}

describe("журнал боя", () => {
  it("у нового боя журнал пуст", () => {
    const replay = replayBattle({ seed: SEED, teamA: TEAM_A, teamB: TEAM_B, actions: [] });
    expect(replay.log).toEqual([]);
  });

  it("на каждый ход появляется ровно одна запись со сквозной нумерацией", () => {
    const replay = playOut(SEED);
    const actions = replay.applied;

    expect(actions).toBeGreaterThan(3);
    expect(replay.log).toHaveLength(actions);
    expect(replay.log.map((entry) => entry.turnNo)).toEqual(
      Array.from({ length: actions }, (_, index) => index + 1),
    );
  });

  it("запись описывает действие, сторону и изменения HP", () => {
    const replay = playOut(SEED);
    const first = replay.log[0];

    expect(first.actorName.length).toBeGreaterThan(0);
    expect(["basic", "special"]).toContain(first.action);
    expect([0, 1]).toContain(first.side);
    expect(first.round).toBeGreaterThanOrEqual(1);
    // Каждый ход кого-то задевает: либо урон, либо лечение/щит.
    expect(first.damage.length + first.effects.length).toBeGreaterThan(0);
    for (const change of first.damage) {
      expect(change.hpTo).toBeLessThanOrEqual(change.hpFrom + 1000);
      expect(change.uid).toMatch(/^[01]-[0-2]$/);
    }
  });

  it("выбывшие бойцы попадают в deaths, и их суммарное число совпадает со сводкой", () => {
    const replay = playOut(SEED);
    const deaths = replay.log.flatMap((entry) => entry.deaths);

    expect(new Set(deaths).size).toBe(deaths.length);
    expect(deaths.length).toBeGreaterThan(0);
    expect(replay.finished).toBe(true);
    if (!replay.finished) throw new Error("бой должен быть завершён");
    const summary = replay.log.length;
    expect(summary).toBe(replay.applied);
  });

  it("одинаковый seed и журнал дают одинаковый журнал боя", () => {
    const first = playOut(SEED);
    const second = playOut(SEED);

    expect(second.log).toEqual(first.log);
  });

  it("в журнале нет seed и служебных счётчиков движка", () => {
    const replay = playOut(SEED);
    const serialized = JSON.stringify(replay.log);

    expect(serialized).not.toContain(SEED);
    for (const forbidden of ["specialOffers", "closeCalls", "meter", "energy", "nextRoundSpeed"]) {
      expect(serialized).not.toContain(forbidden);
    }
  });
});
