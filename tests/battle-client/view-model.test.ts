import { describe, expect, it } from "vitest";
import {
  actionAvailability,
  arenaModel,
  currentBattleBanner,
  historyRows,
  fighterNames,
  isMyTurn,
  logText,
  remainingLabel,
  resultModel,
  teamSides,
} from "@/lib/battle-client/view-model";
import type { BattleHistoryEntry } from "@/lib/battle-client/types";
import { fighter, finishedView, makeView } from "./fixtures";

/**
 * Модель экрана боя: очередь, цели, доступность кнопок и итог.
 * Модуль не считает урон — он только раскладывает ответ сервера по карточкам,
 * поэтому проверки идут на синтетических `BattleView`.
 */
describe("модель арены", () => {
  it("показывает состав игрока первым независимо от стороны", () => {
    const asSideA = teamSides(makeView());
    expect(asSideA.mine[0]?.uid).toBe("0-0");
    expect(asSideA.foe[0]?.uid).toBe("1-0");

    const asSideB = teamSides(makeView({ you: { playerId: "player-b", side: 1 } }));
    expect(asSideB.mine[0]?.uid).toBe("1-0");
    expect(asSideB.foe[0]?.uid).toBe("0-0");
  });

  it("определяет свой ход только у активной партии своей стороны", () => {
    expect(isMyTurn(makeView())).toBe(true);
    expect(isMyTurn(makeView({ turn: { ...makeView().turn!, side: 1, actorUid: "1-0" } }))).toBe(false);
    expect(isMyTurn(makeView({ status: "finished", turn: null }))).toBe(false);
  });

  it("помечает действующего бойца и доступные цели", () => {
    const model = arenaModel(makeView());

    expect(model.actingUid).toBe("0-0");
    expect(model.myTurn).toBe(true);
    expect(model.mine[0]?.isActing).toBe(true);
    expect(model.foe.map((entry) => entry.basicTarget)).toEqual([true, true, false]);
    expect(model.foe.map((entry) => entry.specialTarget)).toEqual([true, true, true]);
  });

  it("выключает способность с причиной на перезарядке", () => {
    const view = makeView({
      turn: { ...makeView().turn!, canSpecial: false },
      teams: {
        a: [fighter("0-0", { cooldown: 2 }), fighter("0-1"), fighter("0-2")],
        b: [fighter("1-0"), fighter("1-1"), fighter("1-2")],
      },
    });
    const actions = actionAvailability(view);

    expect(actions.basic.enabled).toBe(true);
    expect(actions.special.enabled).toBe(false);
    expect(actions.special.reason).toBe("Перезарядка: 2");
  });

  it("объясняет, почему нельзя ходить вне своей очереди и в завершённом бою", () => {
    const opponentTurn = actionAvailability(makeView({ turn: { ...makeView().turn!, side: 1 } }));
    expect(opponentTurn.basic.enabled).toBe(false);
    expect(opponentTurn.basic.reason).toBe("Ход соперника");

    const finished = actionAvailability(finishedView());
    expect(finished.basic.enabled).toBe(false);
    expect(finished.basic.reason).toBe("Бой завершён");
  });

  it("подписывает эффекты именами из утверждённых правил", () => {
    const view = makeView({
      teams: {
        a: [fighter("0-0", { effects: [{ id: "defenseUp", turns: 2 }] }), fighter("0-1"), fighter("0-2")],
        b: [fighter("1-0"), fighter("1-1"), fighter("1-2")],
      },
    });
    const effect = arenaModel(view).mine[0]?.effects[0];

    expect(effect?.name).toBe("Защита ↑");
    expect(effect?.kind).toBe("buff");
    expect(effect?.turns).toBe(2);
  });

  it("считает процент HP и не выходит за границы", () => {
    const view = makeView({
      teams: {
        a: [fighter("0-0", { hp: 30, maxHp: 24 }), fighter("0-1", { hp: 0, alive: false }), fighter("0-2")],
        b: [fighter("1-0"), fighter("1-1"), fighter("1-2")],
      },
    });
    const model = arenaModel(view);

    expect(model.mine[0]?.hpPct).toBe(100);
    expect(model.mine[1]?.hpPct).toBe(0);
    expect(model.mine[1]?.alive).toBe(false);
  });
});

describe("итог боя", () => {
  it("показывает победу, награду и подробности", () => {
    const result = resultModel(finishedView());

    expect(result.tone).toBe("win");
    expect(result.title).toBe("ПОБЕДА");
    expect(result.reward).toEqual({ amount: 30, totalXp: 130 });
    expect(result.details.join(" ")).toContain("Раундов: 7");
    expect(result.note).toBeNull();
  });

  it("различает поражение и ничью с точки зрения игрока", () => {
    expect(resultModel(finishedView({ outcome: "win_b" })).title).toBe("ПОРАЖЕНИЕ");
    expect(resultModel(finishedView({ outcome: "draw" })).title).toBe("НИЧЬЯ");
    expect(
      resultModel(finishedView({ you: { playerId: "player-b", side: 1 }, outcome: "win_b" })).tone,
    ).toBe("win");
  });

  it("объясняет отсутствие награды при отмене, истечении и дневном лимите", () => {
    expect(resultModel(finishedView({ status: "abandoned", reward: null })).note).toContain("отменён");
    expect(resultModel(finishedView({ status: "expired", reward: null })).note).toContain("истекло");
    const capped = resultModel(finishedView({ reward: null }), 300);
    expect(capped.note).toContain("300");
    expect(capped.reward).toBeNull();
  });
});

describe("ожидание и баннер хаба", () => {
  it("показывает остаток времени до истечения", () => {
    const now = Date.parse("2026-12-20T10:00:00.000Z");
    const expires = "2026-12-20T10:04:07.000Z";

    expect(remainingLabel(expires, now)).toBe("4:07");
    expect(remainingLabel(expires, Date.parse(expires))).toBeNull();
    expect(remainingLabel("не дата", now)).toBeNull();
  });

  it("подсказывает, что делать с текущей партией", () => {
    const waiting = currentBattleBanner(
      makeView({ status: "waiting", turn: null, teams: { a: makeView().teams.a, b: [] } }),
      Date.parse("2026-12-20T11:57:00.000Z"),
    );
    expect(waiting?.action).toBe("wait");
    expect(waiting?.text).toContain("3:00");

    expect(currentBattleBanner(makeView())?.action).toBe("open");
    expect(currentBattleBanner(finishedView())?.action).toBe("result");
    expect(currentBattleBanner(makeView({ status: "expired", turn: null }))).toBeNull();
  });
});

describe("история матчей", () => {
  const entry: BattleHistoryEntry = {
    id: "battle-1",
    mode: "pvp",
    status: "finished",
    outcome: "win_b",
    side: 1,
    opponent: "Тимур",
    createdAt: "2026-12-12T21:04:00.000Z",
    finishedAt: "2026-12-12T21:30:00.000Z",
    summary: null,
  };

  it("подписывает результат с точки зрения игрока", () => {
    const [row] = historyRows([entry]);
    expect(row?.title).toBe("ПОБЕДА");
    expect(row?.tone).toBe("win");
    expect(row?.modeLabel).toBe("PvP");
    expect(row?.opponent).toBe("Тимур");
    expect(row?.dateLabel).toBe("12.12 21:30 UTC");
  });

  it("не выдаёт поражение за победу и подписывает PvE как бой с ИИ", () => {
    expect(historyRows([{ ...entry, side: 0 }])[0]?.title).toBe("ПОРАЖЕНИЕ");
    expect(historyRows([{ ...entry, mode: "pve", opponent: null }])[0]?.opponent).toBe("ИИ");
  });
});

describe("журнал боя", () => {
  it("собирает строку из данных сервера", () => {
    const view = makeView();
    const names = fighterNames(view);
    const text = logText(
      {
        turnNo: 12,
        round: 3,
        side: 0,
        actorUid: "0-1",
        actorName: names["0-1"]!,
        action: "basic",
        targetUid: "1-0",
        damage: [{ uid: "1-0", hpFrom: 24, hpTo: 17, shieldFrom: 0, shieldTo: 0 }],
        effects: [{ uid: "1-0", id: "defenseDown", added: true }],
        deaths: [],
      },
      names,
    );

    expect(text).toContain("→ Боец 1-0");
    expect(text).toContain("−7 HP");
    expect(text).toContain("+Защита ↓");
    // В журнале только имена бойцов, uid остаётся внутренним идентификатором.
    expect(text).not.toMatch(/1-0: \+?\d/);
  });

  it("подписывает лечение, щиты и выбывание", () => {
    const view = makeView();
    const names = fighterNames(view);
    const text = logText(
      {
        turnNo: 3,
        round: 1,
        side: 1,
        actorUid: "1-1",
        actorName: names["1-1"]!,
        action: "special",
        targetUid: null,
        damage: [
          { uid: "1-0", hpFrom: 10, hpTo: 16, shieldFrom: 0, shieldTo: 4 },
          { uid: "0-2", hpFrom: 5, hpTo: 0, shieldFrom: 5, shieldTo: 0 },
        ],
        effects: [],
        deaths: ["0-2"],
      },
      names,
    );

    expect(text).toContain("способность");
    expect(text).toContain("+6 HP");
    expect(text).toContain("щит +4");
    expect(text).toContain("выбывает");
  });
});
