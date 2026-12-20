import { describe, expect, it } from "vitest";
import catalog from "@/lib/catalog.json";
import { canUseSpecial, createSession, sessionApply, sessionNextActor } from "@/lib/battle/engine";
import {
  BattleIntegrityError,
  battleSnapshot,
  battleSummary,
  computerDecision,
  intentFromDecision,
  intentProblem,
  isBattleIntent,
  outcomeKind,
  replayBattle,
  type StoredBattleAction,
} from "@/lib/battle/session";
import { opponentTeam } from "@/lib/battle/opponent";
import { specsOfCardIds } from "@/lib/battle/catalog";

/**
 * Серверное состояние боя: восстановление из seed и журнала решений.
 *
 * Проверяется главное свойство, на котором держится API: бой можно заново
 * собрать из seed и журнала, причём результат совпадает с пошаговым
 * применением решений. Если это ломается, ломается перезагрузка и защита от
 * гонок, поэтому проверки идут до интеграционных тестов.
 */

const SEED = "a4f1".repeat(16);
const TEAM_A = specsOfCardIds(["C001", "C006", "C011"]);
const TEAM_B = specsOfCardIds(["C016", "C021", "C026"]);

/** Играет бой до конца решениями движка, каждый раз пересобирая его с нуля. */
function playOut(seed: string, actions: StoredBattleAction[] = []) {
  let replay = replayBattle({ seed, teamA: TEAM_A, teamB: TEAM_B, actions });
  const applied: StoredBattleAction[] = [...actions];

  for (let guard = 0; replay.current && guard < 200; guard++) {
    const intent = intentFromDecision(computerDecision(replay.session));
    applied.push({ turnNo: replay.applied + 1, side: replay.current.side, intent });
    replay = replayBattle({ seed, teamA: TEAM_A, teamB: TEAM_B, actions: applied });
  }

  return { replay, actions: applied };
}

/**
 * Боевые поля без счётчиков решений: ИИ при выборе действия увеличивает
 * служебные счётчики (`specialOffers`, `closeCalls`), но в журнал попадает
 * только само решение — на механику и на итог это не влияет.
 */
function battleFields(session: { battle: { teams: { uid: string; hp: number; shield: number; alive: boolean; cooldown: number; effects: { id: string; turns: number }[] }[][] } }) {
  return session.battle.teams.map((team) =>
    team.map((fighter) => ({
      uid: fighter.uid,
      hp: fighter.hp,
      shield: fighter.shield,
      alive: fighter.alive,
      cooldown: fighter.cooldown,
      effects: fighter.effects.map((effect) => `${effect.id}:${effect.turns}`),
    })),
  );
}

describe("восстановление боя из seed и журнала", () => {
  it("новый бой отдаёт очередь хода и три карты в каждой команде", () => {
    const replay = replayBattle({ seed: SEED, teamA: TEAM_A, teamB: TEAM_B, actions: [] });
    const snapshot = battleSnapshot(replay);

    expect(replay.applied).toBe(0);
    expect(replay.finished).toBe(false);
    expect(snapshot.turn?.actorUid).toBe(replay.current?.uid);
    expect(snapshot.teams[0]).toHaveLength(3);
    expect(snapshot.teams[1]).toHaveLength(3);
    expect(snapshot.turn?.targets).toEqual(
      replay.session.battle.teams[1].map((fighter) => fighter.uid),
    );
  });

  it("не отдаёт seed и внутреннее состояние в публичном виде", () => {
    const replay = replayBattle({ seed: SEED, teamA: TEAM_A, teamB: TEAM_B, actions: [] });
    const json = JSON.stringify(battleSnapshot(replay));

    expect(json).not.toContain(SEED);
    expect(json).not.toContain("rng");
    expect(json).not.toContain("policy");
    expect(json).not.toContain("stats");
  });

  it("одинаковый seed и журнал дают одинаковое состояние", () => {
    const first = battleSnapshot(replayBattle({ seed: SEED, teamA: TEAM_A, teamB: TEAM_B, actions: [] }));
    const second = battleSnapshot(replayBattle({ seed: SEED, teamA: TEAM_A, teamB: TEAM_B, actions: [] }));

    expect(second).toEqual(first);
  });

  it("разные seed дают разные бои", () => {
    const other = "b7c2".repeat(16);
    const first = playOut(SEED, []);
    const second = playOut(other, []);

    expect(second.actions.length).toBeGreaterThan(0);
    expect(battleSnapshot(second.replay)).not.toEqual(battleSnapshot(first.replay));
  });

  it("пошаговое применение совпадает с восстановлением из журнала", () => {
    // Живая сессия, как её ведёт сервер во время запроса.
    const live = createSession(TEAM_A, TEAM_B, SEED);
    const actions: StoredBattleAction[] = [];

    for (let turn = 1; turn <= 12; turn++) {
      const actor = sessionNextActor(live);
      if (!actor) break;
      const decision = computerDecision(live);
      actions.push({ turnNo: turn, side: actor.side, intent: intentFromDecision(decision) });
      sessionApply(live, decision);
    }

    expect(actions.length).toBe(12);

    // Серверное состояние всегда «после выбора следующего бойца»: выбор
    // начинает раунд и гасит эффекты, поэтому и живая сессия сравнивается
    // после такого же шага.
    sessionNextActor(live);

    const restored = replayBattle({ seed: SEED, teamA: TEAM_A, teamB: TEAM_B, actions });
    expect(battleFields(restored.session)).toEqual(battleFields(live));
    expect(restored.session.battle.round).toBe(live.battle.round);
    expect(restored.session.battle.winner).toBe(live.battle.winner);
    expect(restored.applied).toBe(actions.length);
  });

  it("бой доигрывается до итога, а журнал не теряет ходов", () => {
    const { replay, actions } = playOut(SEED, []);

    expect(replay.finished).toBe(true);
    expect(replay.current).toBeNull();
    expect(replay.applied).toBe(actions.length);
    expect(actions.map((action) => action.turnNo)).toEqual(actions.map((_, index) => index + 1));
    expect(["win_a", "win_b", "draw"]).toContain(replay.outcome);
    expect(battleSnapshot(replay).turn).toBeNull();
    expect(battleSnapshot(replay).summary?.winner).toBe(replay.outcome);
  });

  it("итог боя и сводка согласованы", () => {
    const { replay } = playOut(SEED, []);
    const summary = battleSummary(replay.session);

    expect(summary.winner).toBe(replay.outcome);
    expect(summary.rounds).toBeGreaterThan(0);
    expect(summary.actions).toBe(replay.applied);
    expect(outcomeKind(0)).toBe("win_a");
    expect(outcomeKind(1)).toBe("win_b");
    expect(outcomeKind("draw")).toBe("draw");
  });
});

describe("проверка намерений игрока", () => {
  it("разрешает базовую атаку по любой живой цели и отвергает чужой uid", () => {
    const replay = replayBattle({ seed: SEED, teamA: TEAM_A, teamB: TEAM_B, actions: [] });
    const enemy = replay.session.battle.teams[1][0]!;
    const ally = replay.session.battle.teams[0][0]!;

    expect(intentProblem(replay, { action: "basic", target: enemy.uid })).toBeNull();
    expect(intentProblem(replay, { action: "basic", target: ally.uid })).toBe("недопустимая цель");
    expect(intentProblem(replay, { action: "basic", target: "1-9" })).toBe("недопустимая цель");
  });

  it("не разрешает способность на перезарядке", () => {
    let replay = replayBattle({ seed: SEED, teamA: TEAM_A, teamB: TEAM_B, actions: [] });
    const actions: StoredBattleAction[] = [];
    let checked = 0;

    for (let guard = 0; replay.current && guard < 40; guard++) {
      const actor = replay.current;
      const available = canUseSpecial(replay.session.battle, actor);
      const problem = intentProblem(replay, { action: "special" });

      if (!available) {
        expect(problem).toBe("способность недоступна");
        checked += 1;
      } else {
        expect(problem).toBeNull();
      }

      const intent = intentFromDecision(computerDecision(replay.session));
      actions.push({ turnNo: replay.applied + 1, side: actor.side, intent });
      replay = replayBattle({ seed: SEED, teamA: TEAM_A, teamB: TEAM_B, actions });
    }

    expect(checked).toBeGreaterThan(0);
  });

  it("после завершения боя ходить нельзя", () => {
    const { replay } = playOut(SEED, []);

    expect(intentProblem(replay, { action: "basic" })).toBe("бой уже завершён");
  });
});

describe("целостность журнала", () => {
  it("требует непрерывную нумерацию ходов", () => {
    const replay = replayBattle({ seed: SEED, teamA: TEAM_A, teamB: TEAM_B, actions: [] });
    const intent = intentFromDecision(computerDecision(replay.session));

    expect(() =>
      replayBattle({ seed: SEED, teamA: TEAM_A, teamB: TEAM_B, actions: [{ turnNo: 2, side: 0, intent }] }),
    ).toThrow(BattleIntegrityError);
  });

  it("требует правильную сторону хода", () => {
    const replay = replayBattle({ seed: SEED, teamA: TEAM_A, teamB: TEAM_B, actions: [] });
    const intent = intentFromDecision(computerDecision(replay.session));
    const wrongSide = replay.current!.side === 0 ? 1 : 0;

    expect(() =>
      replayBattle({ seed: SEED, teamA: TEAM_A, teamB: TEAM_B, actions: [{ turnNo: 1, side: wrongSide, intent }] }),
    ).toThrow(BattleIntegrityError);
  });

  it("отвергает испорченный seed", () => {
    expect(() => replayBattle({ seed: "нет", teamA: TEAM_A, teamB: TEAM_B, actions: [] })).toThrow(
      BattleIntegrityError,
    );
  });

  it("распознаёт только допустимые намерения", () => {
    expect(isBattleIntent({ action: "basic" })).toBe(true);
    expect(isBattleIntent({ action: "special", target: "1-2" })).toBe(true);
    expect(isBattleIntent({ action: "special", target: "2-0" })).toBe(false);
    expect(isBattleIntent({ action: "ult" })).toBe(false);
    expect(isBattleIntent(null)).toBe(false);
    expect(isBattleIntent([])).toBe(false);
  });
});

describe("состав ИИ", () => {
  it("детерминирован и подчиняется правилам команды", () => {
    const first = opponentTeam(SEED, TEAM_A);
    const second = opponentTeam(SEED, TEAM_A);

    expect(second).toEqual(first);
    expect(first).toHaveLength(3);
    expect(new Set(first.map((spec) => spec.characterId)).size).toBe(3);
    expect(new Set(first.map((spec) => spec.cardId)).size).toBe(3);
  });

  it("подбирает редкости по составу игрока", () => {
    const rarities = (cards: { cardId: string }[]) =>
      cards
        .map((spec) => catalog.cards.find((entry) => entry.id === spec.cardId)?.rarity ?? "")
        .sort()
        .join(",");

    expect(rarities(opponentTeam(SEED, TEAM_A))).toBe(rarities(TEAM_A));

    const legendary = specsOfCardIds(["C005", "C010", "C015"]);
    expect(rarities(opponentTeam(SEED, legendary))).toBe(rarities(legendary));
  });
});
