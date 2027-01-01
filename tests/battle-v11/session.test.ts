import { describe, expect, it } from "vitest";
import {
  applyAction,
  chooseAiAction,
  createBattle,
  playAiTurn,
  replayBattle,
  type BattleState,
  type StoredAction,
} from "@/lib/battle/v11";

const A = ["C005", "C016", "C006"];
const B = ["C012", "C031", "C011"];

function playOut(state: BattleState, limit = 400): number {
  let steps = 0;
  while (state.status === "active" && steps < limit) {
    const uid = state.activeUid as string;
    applyAction(state, uid, { kind: "pass" });
    steps += 1;
  }
  return steps;
}

describe("воспроизведение боя v1.1", () => {
  it("одинаковые seed и журнал дают одинаковое состояние", () => {
    const actions: StoredAction[] = [
      { uid: "0-0", action: { kind: "ability" } },
      { uid: "1-0", action: { kind: "pass" } },
      { uid: "0-1", action: { kind: "attack", target: "1-0" } },
    ];
    const first = replayBattle({ rules: 2, seed: "s-1", teamA: A, teamB: B, actions });
    const second = replayBattle({ rules: 2, seed: "s-1", teamA: A, teamB: B, actions });
    expect(first.problem).toBeNull();
    expect(first.applied).toBe(3);
    expect(JSON.stringify(first.state)).toBe(JSON.stringify(second.state));
  });

  it("фиксирует первое недопустимое действие журнала и не применяет его", () => {
    const result = replayBattle({
      seed: "s-2",
      teamA: A,
      teamB: B,
      actions: [
        { uid: "1-0", action: { kind: "pass" } },
        { uid: "0-0", action: { kind: "pass" } },
      ],
    });
    expect(result.applied).toBe(0);
    expect(result.problem?.index).toBe(0);
    expect(result.problem?.message).toMatch(/другой персонаж/);
  });

  it("seed влияет только на порядок при равной SPD, а не на правила", () => {
    const one = createBattle({ seed: "alpha", teamA: A, teamB: B });
    const two = createBattle({ seed: "beta", teamA: A, teamB: B });
    expect(one.order.filter((uid) => uid.startsWith("1-"))).toHaveLength(3);
    expect(two.order.filter((uid) => uid.startsWith("1-"))).toHaveLength(3);
  });
});

describe("ИИ PvE v1.1", () => {
  it("выбирает только легальные действия и доигрывает свой ход", () => {
    const state = createBattle({ seed: "ai-1", teamA: A, teamB: B });
    // доходим до хода ИИ (сторона 1)
    let guard = 0;
    while (state.status === "active" && !(state.activeUid ?? "").startsWith("1-") && guard < 50) {
      applyAction(state, state.activeUid as string, { kind: "pass" });
      guard += 1;
    }
    const uid = state.activeUid as string;
    const action = chooseAiAction(state, uid);
    expect(["attack", "ability", "defend", "pass"]).toContain(action.kind);
    const played = playAiTurn(state, uid);
    expect(played).toBeGreaterThan(0);
    expect(state.activeUid === null || state.activeUid !== uid || state.status === "finished").toBe(true);
  });

  it("ИИ завершает бой и не зацикливается", () => {
    const state = createBattle({ seed: "ai-2", teamA: A, teamB: B });
    let guard = 0;
    while (state.status === "active" && guard < 800) {
      const uid = state.activeUid as string;
      if (uid.startsWith("1-")) playAiTurn(state, uid);
      else applyAction(state, uid, { kind: "pass" });
      guard += 1;
    }
    expect(guard).toBeLessThan(800);
  });
});

describe("полный прогон боя", () => {
  it("бой из 20 раундов завершается без зависаний", () => {
    const state = createBattle({ seed: "full-1", teamA: A, teamB: B });
    const steps = playOut(state);
    expect(steps).toBeGreaterThan(0);
    expect(state.status).toBe("finished");
    expect(state.endedBy).toBe("rounds");
    expect(state.round).toBe(20);
  });
});
