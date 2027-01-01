import { describe, expect, it } from "vitest";
import {
  BattleRuleError,
  abilityState,
  applyAction,
  cardOf,
  chooseAiAction,
  replayBattle,
  type StoredAction,
  createBattle,
  effectiveAtk,
  effectiveSpd,
  summary,
  type BattleAction,
  type BattleState,
  type FighterState,
} from "@/lib/battle/v11";

function battle(teamA: string[], teamB: string[], seed = "test-seed"): BattleState {
  return createBattle({ rules: 2, seed, teamA, teamB });
}

function act(state: BattleState, action: BattleAction, uid = state.activeUid as string): BattleState {
  return applyAction(state, uid, action);
}

function pass(state: BattleState): void {
  applyAction(state, state.activeUid as string, { kind: "pass" });
}

function untilActive(state: BattleState, uid: string): void {
  let guard = 0;
  while (state.status === "active" && state.activeUid !== uid && guard < 400) {
    pass(state);
    guard += 1;
  }
  expect(state.activeUid, `не дошли до хода ${uid}`).toBe(uid);
}

function fighter(state: BattleState, uid: string): FighterState {
  const found = state.fighters[uid];
  if (!found) throw new Error(`нет бойца ${uid}`);
  return found;
}

// Составы подобраны так, чтобы персонажи не повторялись больше двух раз.
const A = ["C005", "C016", "C006"]; // Феоктистов, Полушин, Юдаев
const B = ["C012", "C031", "C011"]; // Козленко, Мосалев, Козленко

describe("движок v1.1: создание боя и очередь", () => {
  it("создаёт бой 3 на 3 и сортирует очередь по SPD", () => {
    const state = battle(A, B);
    expect(Object.keys(state.fighters)).toHaveLength(6);
    expect(state.round).toBe(1);
    expect(state.activeUid).toBe("0-0"); // C005, SPD 8
    const spds = state.order.map((uid) => effectiveSpd(fighter(state, uid)));
    expect(spds).toEqual([...spds].sort((left, right) => right - left));
    expect(state.od).toBe(2);
  });

  it("фиксирует порядок на раунд, даже если SPD меняется внутри раунда", () => {
    const state = battle(A, B);
    const order = [...state.order];
    act(state, { kind: "ability" }); // C005 даёт себе +2 SPD
    expect(state.order).toEqual(order);
    expect(effectiveSpd(fighter(state, "0-0"))).toBe(10);
  });

  it("требует ровно три карты и не больше двух версий одного персонажа", () => {
    expect(() => battle(["C001", "C002"], B)).toThrow(BattleRuleError);
    expect(() => battle(["C001", "C002", "C003"], B)).toThrow(/версий одного персонажа/);
    expect(() => battle(["C001", "C002", "C012"], B)).not.toThrow();
  });
});

describe("движок v1.1: ОД и действия", () => {
  it("обычная атака наносит округлённые 80% атаки, за ход их две", () => {
    const state = battle(A, B);
    act(state, { kind: "attack", target: "1-0" }); // C012: 30 − 7 = 23
    expect(fighter(state, "1-0").hp).toBe(23);
    expect(state.od).toBe(1);
    act(state, { kind: "attack", target: "1-0" });
    expect(fighter(state, "1-0").hp).toBe(16);
    expect(state.activeUid).not.toBe("0-0");
  });

  it("способность за 2 ОД занимает весь ход", () => {
    const state = battle(A, B);
    act(state, { kind: "ability" });
    expect(state.activeUid).toBe("1-0"); // ход перешёл к C012
    expect(fighter(state, "0-0").cooldownReadyTurn).toBe(5); // ход 1 + КД 3 + 1
  });

  it("одну и ту же способность нельзя использовать дважды за ход", () => {
    const state = battle(A, B);
    untilActive(state, "0-1"); // C016, способность за 1 ОД
    act(state, { kind: "ability", target: "1-0" });
    expect(state.od).toBe(1);
    expect(() => act(state, { kind: "ability", target: "1-0" })).toThrow(/дважды/);
    expect(state.od).toBe(1);
  });

  it("пропуск хода завершает ход сразу", () => {
    const state = battle(A, B);
    pass(state);
    expect(state.activeUid).toBe("1-0");
    expect(state.od).toBe(2);
  });

  it("неверная цель отклоняется, ОД не списываются", () => {
    const state = battle(A, B);
    untilActive(state, "0-1"); // C016, способность «7 урона врагу»
    const od = state.od;
    expect(() => act(state, { kind: "ability", target: "0-0" })).toThrow(/живым противником/);
    expect(state.od).toBe(od);
  });
});

describe("движок v1.1: перезарядка", () => {
  it("КД 2: способность недоступна два собственных хода и открывается на третий", () => {
    const state = battle(A, B);
    untilActive(state, "0-1"); // ход N
    act(state, { kind: "ability", target: "1-0" });
    act(state, { kind: "attack", target: "1-0" });

    untilActive(state, "0-1"); // ход N+1
    expect(abilityState(state, fighter(state, "0-1")).ready).toBe(false);
    pass(state);

    untilActive(state, "0-1"); // ход N+2
    expect(abilityState(state, fighter(state, "0-1")).ready).toBe(false);
    pass(state);

    untilActive(state, "0-1"); // ход N+3
    expect(abilityState(state, fighter(state, "0-1")).ready).toBe(true);
  });
});

describe("движок v1.1: защита и щиты", () => {
  it("защита снижает следующее попадание на 30 % с округлением вверх и снимается", () => {
    const state = battle(A, B); // C005: ATK 9; C012: HP 30
    act(state, { kind: "ability" }); // ход C005: горение на C012, +2 SPD союзникам
    untilActive(state, "1-0"); // ход C012: горение 2 → 28 HP
    expect(fighter(state, "1-0").hp).toBe(28);
    act(state, { kind: "defend" });
    act(state, { kind: "attack", target: "0-0" });
    expect(fighter(state, "0-0").hp).toBe(37); // 42 − 5

    untilActive(state, "0-0");
    act(state, { kind: "attack", target: "1-0" }); // 7 × 0,7 = 4,9 → 5
    expect(fighter(state, "1-0").hp).toBe(23);
    act(state, { kind: "attack", target: "1-0" }); // защита уже снята
    expect(fighter(state, "1-0").hp).toBe(16);
  });

  it("защита снимается даже если весь урон поглотил щит", () => {
    const state = battle(A, B);
    act(state, { kind: "ability" });
    untilActive(state, "1-0");
    expect(fighter(state, "1-0").hp).toBe(28); // горение 2
    act(state, { kind: "defend" });
    act(state, { kind: "ability", target: "1-0" }); // щит 5 на себя
    expect(fighter(state, "1-0").shield).toBe(5);

    untilActive(state, "0-0");
    act(state, { kind: "attack", target: "1-0" }); // 5 → щит 5, HP без изменений
    expect(fighter(state, "1-0").shield).toBe(0);
    expect(fighter(state, "1-0").hp).toBe(28);
    expect(fighter(state, "1-0").defending).toBe(false);

    act(state, { kind: "attack", target: "1-0" }); // защита снята: полные 7
    expect(fighter(state, "1-0").hp).toBe(21);
  });

  it("щит заменяется только строго большим значением", () => {
    // C048 — щит 6 союзнику, C057 — щит 4 союзнику, C012 — цель
    const state = battle(A, ["C048", "C057", "C012"]);
    act(state, { kind: "ability" }); // ход C005
    fighter(state, "1-2").shield = 6; // у C012 уже щит 6
    fighter(state, "1-1").shield = 4; // у C057 щит 4

    untilActive(state, "1-0"); // C048: щит 6 на C057 — строго больше 4
    act(state, { kind: "ability", target: "1-1" });
    expect(fighter(state, "1-1").shield).toBe(6);

    untilActive(state, "1-1"); // C057: щит 4 на C012 — меньше 6
    act(state, { kind: "ability", target: "1-2" });
    expect(fighter(state, "1-2").shield).toBe(6);
  });
});

describe("движок v1.1: эффекты", () => {
  it("горение наносит 2 урона и игнорирует щит и защиту", () => {
    const state = battle(A, B);
    const target = fighter(state, "1-0");
    target.shield = 5;
    target.defending = true;
    target.effects.push({ id: "burn", value: 2, turns: 2, appliedOnOwnTurn: false });

    untilActive(state, "1-0");
    expect(target.hp).toBe(28); // 30 − 2
    expect(target.shield).toBe(5);
    expect(target.defending).toBe(true);
  });

  it("яд бьёт по 1 за стак, стаки ограничены тремя", () => {
    const state = battle(A, ["C006", "C031", "C011"]);
    const target = fighter(state, "0-0");
    target.effects.push({ id: "poison", value: 3, turns: 2, appliedOnOwnTurn: false });

    untilActive(state, "1-0"); // C006 (яд)
    act(state, { kind: "ability", target: "0-0" });
    expect(target.effects.find((effect) => effect.id === "poison")?.value).toBe(3);

    untilActive(state, "0-0");
    expect(target.hp).toBe(39); // 42 − 3
  });

  it("регенерация восстанавливает 3 HP и не превышает максимум", () => {
    const state = battle(["C030", "C016", "C006"], B); // C030 — лечение 8 + регенерация 3
    const caster = fighter(state, "0-0");
    caster.hp = caster.maxHp - 1;
    untilActive(state, "0-0");
    act(state, { kind: "ability", target: "0-0" });

    expect(caster.hp).toBe(caster.maxHp);
    expect(caster.effects.find((effect) => effect.id === "regen")?.turns).toBe(2);
  });

  it("усиление SPD действует два собственных хода и затем исчезает", () => {
    const state = battle(["C073", "C016", "C006"], B); // C073 — SPD +2 союзнику
    untilActive(state, "0-0");
    act(state, { kind: "ability", target: "0-0" });
    expect(effectiveSpd(fighter(state, "0-0"))).toBe(9);
    pass(state); // закрываем ход

    untilActive(state, "0-0"); // N+1
    expect(effectiveSpd(fighter(state, "0-0"))).toBe(9);
    pass(state);

    untilActive(state, "0-0"); // N+2
    expect(effectiveSpd(fighter(state, "0-0"))).toBe(9);
    pass(state);

    untilActive(state, "0-0"); // N+3
    expect(effectiveSpd(fighter(state, "0-0"))).toBe(7);
    expect(fighter(state, "0-0").effects.some((effect) => effect.id === "spdup")).toBe(false);
  });

  it("ослабление и замедление меняют ATK и SPD на −2", () => {
    const state = battle(["C038", "C016", "C006"], B);
    untilActive(state, "0-0");
    act(state, { kind: "ability", target: "1-0" }); // weaken 2 + slow 2
    expect(effectiveAtk(fighter(state, "1-0"))).toBe(4); // 6 − 2
    expect(effectiveSpd(fighter(state, "1-0"))).toBe(3); // 5 − 2
  });

  it("смерть в начале хода от горения отменяет яд, регенерацию и ОД", () => {
    const state = battle(A, B);
    const victim = fighter(state, "1-0");
    victim.hp = 2;
    victim.effects.push({ id: "burn", value: 2, turns: 2, appliedOnOwnTurn: false });
    victim.effects.push({ id: "regen", value: 3, turns: 2, appliedOnOwnTurn: false });

    untilActive(state, "1-1"); // ход 1-0 пропущен: смерть от горения
    expect(victim.alive).toBe(false);
    expect(victim.hp).toBe(0);
    expect(fighter(state, "1-1").hp).toBe(fighter(state, "1-1").maxHp);
  });
});

describe("движок v1.1: массовый урон, комбо и G1", () => {
  it("массовый урон применяется одновременно: все цели выбывают в один момент", () => {
    const state = battle(["C054", "C016", "C006"], B); // C054 — 5 урона всем врагам
    for (const uid of ["1-0", "1-1", "1-2"]) fighter(state, uid).hp = 5;
    untilActive(state, "0-0");
    act(state, { kind: "ability" });
    expect(fighter(state, "1-0").alive).toBe(false);
    expect(fighter(state, "1-1").alive).toBe(false);
    expect(fighter(state, "1-2").alive).toBe(false);
    expect(state.status).toBe("finished");
    expect(state.winner).toBe(0);
    expect(summary(state).deaths).toBe(3);
  });

  it("C005: сначала SPD +2 всем живым союзникам (включая кастера), затем горение врагам", () => {
    const state = battle(["C005", "C012", "C016"], ["C001", "C006", "C011"]);
    act(state, { kind: "ability" });
    for (const uid of ["0-0", "0-1", "0-2"]) {
      expect(effectiveSpd(fighter(state, uid)), uid).toBe(fighter(state, uid).baseSpd + 2);
    }
    for (const uid of ["1-0", "1-1", "1-2"]) {
      expect(fighter(state, uid).effects.some((effect) => effect.id === "burn"), uid).toBe(true);
    }
    const effects = state.log.filter((entry) => entry.type === "effect");
    const lastSpd = effects.map((entry) => entry.effect).lastIndexOf("spdup");
    const firstBurn = effects.findIndex((entry) => entry.effect === "burn");
    expect(lastSpd).toBeGreaterThan(-1);
    expect(firstBurn).toBeGreaterThan(lastSpd);
  });

  it("массовый щит («все живые союзники») включает применяющего (G1)", () => {
    const state = battle(["C058", "C012", "C016"], B);
    untilActive(state, "0-0");
    act(state, { kind: "ability" });
    for (const uid of ["0-0", "0-1", "0-2"]) {
      expect(fighter(state, uid).shield, uid).toBe(5);
    }
  });

  it("одиночный щит можно наложить на себя как на союзника", () => {
    const state = battle(["C001", "C012", "C016"], B);
    untilActive(state, "0-0");
    act(state, { kind: "ability", target: "0-0" });
    expect(fighter(state, "0-0").shield).toBe(5);
  });
});

describe("движок v1.1: завершение боя", () => {
  it("после 20 раундов при равном HP фиксируется ничья", () => {
    const team = ["C001", "C006", "C011"];
    const state = battle(team, team, "draw-seed");
    let guard = 0;
    while (state.status === "active" && guard < 400) {
      pass(state);
      guard += 1;
    }
    expect(state.status).toBe("finished");
    expect(state.round).toBe(20);
    expect(state.endedBy).toBe("rounds");
    expect(state.winner).toBe("draw");
  });

  it("после 20 раундов побеждает сторона с большим суммарным HP", () => {
    const state = battle(["C005", "C016", "C006"], ["C012", "C031", "C011"], "hp-seed");
    let guard = 0;
    while (state.status === "active" && guard < 400) {
      const uid = state.activeUid as string;
      if (uid === "0-0") {
        try {
          applyAction(state, uid, { kind: "attack", target: "1-0" });
        } catch {
          pass(state);
        }
        continue;
      }
      pass(state);
      guard += 1;
    }
    expect(state.status).toBe("finished");
    expect(state.winner).toBe(0);
  });
});

describe("движок v1.1: комбо после урона", () => {
  function setup(card: string) {
    const state = battle([card, "C005", "C016"], B);
    untilActive(state, "0-0");
    return { state, actor: fighter(state, "0-0"), target: fighter(state, "1-2") };
  }

  describe.each([
    ["C009", 7, "burn"],
    ["C023", 5, "weaken"],
    ["C040", 9, "slow"],
    ["C076", 4, "weaken"],
    ["C077", 8, "weaken"],
  ] as const)("%s", (card, damage, effect) => {
    it("пропускает эффект без смены цели после убийства", () => {
      const { state, actor, target } = setup(card);
      target.hp = damage;
      const turn = actor.turnsTaken;
      // Оставляем запас ОД, чтобы начало следующего хода не скрыло двойное списание.
      state.od = cardOf(card, 2).ability.cost + 1;
      act(state, { kind: "ability", target: target.uid });
      expect(target.alive).toBe(false);
      expect(state.status).toBe("active");
      expect(state.od).toBe(1);
      expect(state.usedAbilities).toEqual([card]);
      expect(actor.cooldownReadyTurn).toBe(turn + cardOf(card, 2).ability.cooldown + 1);
      expect(state.log.filter((e) => e.type === "action" && e.actor === actor.uid)).toHaveLength(1);
      expect(state.log.some((e) => e.type === "effect")).toBe(false);
    });

    it("накладывает эффект на выжившую цель", () => {
      const { state, target } = setup(card);
      act(state, { kind: "ability", target: target.uid });
      expect(target.effects).toContainEqual(expect.objectContaining({ id: effect, value: 2 }));
    });

    it("завершает бой после убийства последнего врага", () => {
      const { state, target } = setup(card);
      for (const uid of ["1-0", "1-1"]) Object.assign(fighter(state, uid), { alive: false, hp: 0 });
      target.hp = damage;
      act(state, { kind: "ability", target: target.uid });
      expect(state).toMatchObject({ status: "finished", winner: 0 });
      expect(state.log.some((e) => e.type === "effect")).toBe(false);
    });
  });

  it("отвергает мёртвую цель и союзника до списания ОД и запуска КД", () => {
    const { state, actor, target } = setup("C009");
    Object.assign(target, { alive: false, hp: 0 });
    const before = structuredClone(state);
    for (const uid of [target.uid, actor.uid]) {
      expect(() => act(state, { kind: "ability", target: uid })).toThrow(/живым противником/);
      expect(state).toEqual(before);
    }
  });

  it.each(["C014", "C015", "C018"])("%s сохраняет самоэффект после убийства", (card) => {
    const { state, actor, target } = setup(card);
    target.hp = 1;
    act(state, { kind: "ability", target: target.uid });
    expect(target.alive).toBe(false);
    if (card === "C015") expect(actor.shield).toBe(8);
    else expect(actor.effects).toContainEqual(expect.objectContaining({ id: "atkup", value: 2 }));
  });

  it("воспроизводит добивание C009 из журнала действий", () => {
    const input = { rules: 1 as const, teamA: ["C005", "C009", "C016"], teamB: B, seed: "combo" };
    const state = createBattle(input);
    const actions: StoredAction[] = [];
    function play(action: BattleAction) {
      actions.push({ uid: state.activeUid as string, action });
      act(state, action);
    }
    expect(state.activeUid).toBe("0-0");
    play({ kind: "attack", target: "1-2" });
    play({ kind: "attack", target: "1-2" });
    while (state.activeUid !== "0-1" && actions.length < 8) play({ kind: "pass" });
    expect(state.activeUid).toBe("0-1");
    play({ kind: "ability", target: "1-2" });
    expect(fighter(state, "1-2").alive).toBe(false);
    expect(replayBattle({ ...input, actions })).toEqual({ state, applied: actions.length, problem: null });
  });
});

describe("C065 — Ипотека одобрена", () => {
  const teamA = ["C065", "C016", "C006"];
  const pair = { kind: "ability", allyTarget: "0-1", target: "1-2" } as const;

  it.each(["0-1", "1-2"])("отказ без изменений с одной целью %s", (target) => {
    const state = battle(teamA, B);
    const before = structuredClone(state);
    expect(() => act(state, { kind: "ability", target })).toThrow(/союзник/);
    expect(state).toEqual(before);
  });

  it("применяет оба эффекта по порядку и воспроизводит журнал", () => {
    const state = battle(teamA, B);
    const actor = fighter(state, "0-0");
    const ready = actor.turnsTaken + 4;
    act(state, pair);
    expect(actor.cooldownReadyTurn).toBe(ready);
    expect(state.log.filter(e => e.type === "effect").map(e => [e.target, e.effect, e.amount]))
      .toEqual([["0-1", "spdup", 2], ["1-2", "slow", 2]]);
    expect(replayBattle({ rules: 2, seed: "test-seed", teamA, teamB: B, actions: [{ uid: actor.uid, action: pair }] }).state).toEqual(state);
  });

  it.each([
    {}, { allyTarget: "0-0" }, { ...pair, target: "1-9" }, { ...pair, allyTarget: "0-9" },
    { ...pair, target: "0-1" }, { ...pair, target: "0-2" }, { ...pair, allyTarget: "1-0" },
    { target: "0-0", allyTarget: "1-0" }, { ...pair, extraTarget: "1-1" },
  ])("атомарно отвергает некорректный выбор %j", (targets) => {
    const state = battle(teamA, B);
    const before = structuredClone(state);
    expect(() => act(state, { kind: "ability", ...targets })).toThrow(BattleRuleError);
    expect(state).toEqual(before);
  });

  it.each(["0-1", "1-2"])("не перенаправляет шаг после гибели %s до отправки", uid => {
    const state = battle(teamA, B);
    fighter(state, uid).alive = false;
    const before = structuredClone(state);
    expect(() => act(state, pair)).toThrow(BattleRuleError);
    expect(state).toEqual(before);
  });

  it("разрешает себя, тратит ровно 2 ОД и обновляет срок без суммирования", () => {
    const state = battle(teamA, B);
    state.od = 3;
    const actor = fighter(state, "0-0");
    const foe = fighter(state, pair.target);
    const speed = effectiveSpd(foe);
    actor.effects.push({ id: "spdup", value: 2, turns: 1, appliedOnOwnTurn: false });
    foe.effects.push({ id: "slow", value: 2, turns: 1, appliedOnOwnTurn: false });
    const action = { ...pair, allyTarget: actor.uid };
    act(state, action);
    expect(state.od).toBe(1);
    expect(state.usedAbilities).toEqual(["C065"]);
    expect(() => act(state, action)).toThrow(BattleRuleError);
    expect(state.od).toBe(1);
    expect(effectiveSpd(actor)).toBe(11);
    expect(effectiveSpd(foe)).toBe(speed - 2);
    pass(state);
    for (const target of [actor, foe]) {
      expect(target.effects).toHaveLength(1);
      expect(target.effects[0]?.turns).toBe(2);
    }
    for (let remaining = 1; remaining >= 0; remaining--) {
      for (const target of [foe, actor]) {
        untilActive(state, target.uid);
        pass(state);
        expect(target.effects[0]?.turns ?? 0).toBe(remaining);
      }
    }
  });

  it("ИИ выбирает раненого союзника и разные легальные цели или обычную атаку", () => {
    const foes = new Set<string>();
    let attacks = 0;
    for (let i = 0; i < 32; i++) {
      const state = battle(teamA, B, "pair" + i);
      fighter(state, "0-1").hp = 1;
      const action = chooseAiAction(state, "0-0");
      expect(chooseAiAction(state, "0-0")).toEqual(action);
      if (action.kind === "ability") {
        expect(action.allyTarget).toBe("0-1");
        foes.add(action.target!);
      } else {
        expect(action.kind).toBe("attack");
        attacks++;
      }
      act(state, action);
    }
    expect(foes.size).toBe(3);
    expect(attacks).toBeGreaterThan(0);
  });

  it("лишний союзник недопустим для обычной способности", () => {
    const state = battle(A, B);
    const before = structuredClone(state);
    expect(() => act(state, pair)).toThrow(BattleRuleError);
    expect(state).toEqual(before);
  });
});
