import { describe, expect, it } from "vitest";
import {
  arenaModel,
  effectText,
  historyRows,
  logText,
  myOutcome,
  remainingLabel,
  resultModel,
} from "@/lib/battle-client/view-model";
import type { BattleView } from "@/lib/battle-client/types";
import { ability, finishedView, makeView } from "./fixtures";

/**
 * Производные данные интерфейса v1.1: только раскладка серверного состояния,
 * никаких расчётов урона, ОД и очерёдности на клиенте.
 */

function viewWithCard(cardId: string): BattleView {
  const base = makeView();
  return {
    ...base,
    teams: {
      ...base.teams,
      a: base.teams.a.map((fighter, index) => (index === 0 ? { ...fighter, cardId } : fighter)),
    },
    turn: base.turn ? { ...base.turn, ability: ability() } : null,
  };
}

describe("arenaModel", () => {
  it("показывает ОД, очередь и допустимые цели с сервера", () => {
    const view = makeView();
    const model = arenaModel(view);

    expect(model.myTurn).toBe(true);
    expect(model.od).toBe(2);
    expect(model.actionsEnabled.attack.enabled).toBe(true);
    expect(model.actionsEnabled.defend.enabled).toBe(true);
    expect(model.targets.attack).toEqual(["1-0", "1-1", "1-2"]);
    expect(model.mine).toHaveLength(3);
    expect(model.foe).toHaveLength(3);
    expect(model.activeUid).toBe("0-0");
  });

  it("фильтрует цели способности по фактическому targeting", () => {
    const enemy = arenaModel(viewWithCard("C011"));
    expect(enemy.targets.ability).toEqual(["1-0", "1-1", "1-2"]);
    expect(enemy.ability.requiresTarget).toBe(true);

    const ally = arenaModel(viewWithCard("C001"));
    expect(ally.targets.ability).toEqual(["0-0", "0-1", "0-2"]);
    expect(ally.ability.requiresTarget).toBe(true);

    const self = arenaModel(viewWithCard("C056"));
    expect(self.targets.ability).toEqual(["0-0"]);
    expect(self.ability.requiresTarget).toBe(true);

    const mass = arenaModel(viewWithCard("C005"));
    expect(mass.targets.ability).toEqual([]);
    expect(mass.ability.requiresTarget).toBe(false);
  });

  it("блокирует действия, когда ходит соперник", () => {
    const view = makeView({
      turn: {
        actorUid: "1-0",
        side: 1,
        round: 2,
        od: 2,
        canAttack: true,
        ability: ability(),
        targets: { enemy: ["0-0"], ally: [] },
      },
    });
    const model = arenaModel(view);

    expect(model.myTurn).toBe(false);
    expect(model.actionsEnabled.attack.enabled).toBe(false);
    expect(model.actionsEnabled.attack.reason).toContain("другой");
  });

  it("не включает способность на перезарядке", () => {
    const view = makeView({
      turn: {
        actorUid: "0-0",
        side: 0,
        round: 3,
        od: 1,
        canAttack: true,
        ability: ability({ usable: false, ready: false, remaining: 2, reason: "перезарядка до хода 5" }),
        targets: { enemy: ["1-0"], ally: [] },
      },
    });
    const model = arenaModel(view);

    expect(model.actionsEnabled.ability.enabled).toBe(false);
    expect(model.ability.remaining).toBe(2);
    expect(model.actionsEnabled.attack.enabled).toBe(true);
  });
});

describe("resultModel", () => {
  it("определяет победу относительно стороны игрока", () => {
    const result = resultModel(finishedView());
    expect(result.title).toBe("Победа");
    expect(result.reward).toEqual({ amount: 30, totalXp: 130 });
    expect(result.details.join(" ")).toContain("HP");
  });

  it("различает поражение, ничью и отмену", () => {
    expect(resultModel(finishedView({ outcome: "win_b" })).title).toBe("Поражение");
    expect(resultModel(finishedView({ outcome: "draw" })).title).toBe("Ничья");
    expect(resultModel(finishedView({ status: "abandoned", outcome: null, summary: null })).title).toBe("Бой отменён");
    expect(myOutcome(finishedView({ outcome: "win_b" }))).toBe("loss");
  });
});

describe("журнал и история", () => {
  it("переводит события движка в подписи", () => {
    const names = { "0-0": "Антон", "1-0": "Борис" };
    expect(logText({ round: 1, turn: 1, type: "action", actor: "0-0", note: "attack:1-0" }, names)).toContain(
      "Антон атакует",
    );
    expect(
      logText({ round: 1, turn: 2, type: "action", actor: "0-0", note: "ability:C005:1-0" }, names, { C005: "Пламя" }),
    ).toContain("Пламя");
    expect(logText({ round: 1, turn: 3, type: "damage", target: "1-0", amount: 5 }, names)).toBe(
      "Борис теряет 5 HP",
    );
    expect(logText({ round: 1, turn: 4, type: "death", target: "1-0" }, names)).toContain("выбывает");
  });

  it("раскладывает историю по исходам", () => {
    const rows = historyRows([
      {
        id: "b1",
        mode: "pvp",
        status: "finished",
        outcome: "win_a",
        side: 0,
        opponent: "Друг",
        createdAt: "2026-12-20T10:00:00.000Z",
        finishedAt: "2026-12-20T10:10:00.000Z",
        summary: null,
      },
      {
        id: "b2",
        mode: "pve",
        status: "finished",
        outcome: "win_a",
        side: 1,
        opponent: null,
        createdAt: "2026-12-20T11:00:00.000Z",
        finishedAt: null,
        summary: null,
      },
    ]);

    expect(rows[0]?.title).toBe("Победа");
    expect(rows[1]?.title).toBe("Поражение");
    expect(rows[1]?.opponent).toBe("ИИ");
  });

  it("подписывает эффекты и остаток времени", () => {
    expect(effectText({ id: "burn", value: 2, turns: 2 })).toContain("Горение");
    expect(effectText({ id: "poison", value: 3, turns: 1 })).toContain("×3");
    expect(remainingLabel("2026-12-20T10:10:00.000Z", new Date("2026-12-20T10:07:30.000Z").getTime())).toBe("2:30");
    expect(effectText({ id: "regen", value: 3, turns: 2 })).toContain("Регенерация");
  });
});

it("C065: предлагает живых союзников, включая себя, затем живых врагов", () => {
  const view = viewWithCard("C065");
  view.teams.a[1]!.alive = false;
  view.teams.b[0]!.alive = false;
  const model = arenaModel(view);
  expect(model.targets.ability).toEqual(["0-0", "0-2"]);
  expect(model.ability.pairEnemies).toEqual(["1-1", "1-2"]);
  expect(model.actionsEnabled.ability.enabled).toBe(true);
  view.turn!.targets.enemy = [];
  expect(arenaModel(view).actionsEnabled.ability.enabled).toBe(false);
});

it("C065: обновление того же хода сохраняет выбор, гибель и смена хода сбрасывают", () => {
  const view = viewWithCard("C065");
  const key = arenaModel(view).selectionKey;
  expect(arenaModel(structuredClone(view)).selectionKey).toBe(key);
  expect(arenaModel({ ...view, turnNo: view.turnNo + 1 }).selectionKey).not.toBe(key);
  for (const team of ["a", "b"] as const) {
    const changed = structuredClone(view);
    changed.teams[team][1]!.alive = false;
    expect(arenaModel(changed).selectionKey).not.toBe(key);
  }
});
