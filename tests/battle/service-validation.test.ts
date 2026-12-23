import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({ getPool: vi.fn() }));

import { BattleError, normalizeCards, normalizeIntent, normalizeMode } from "@/lib/battle/service";

/**
 * Контракт хода v1.1 на входе сервиса: клиент не может прислать урон, ОД или
 * собственную цель вне действия. Всё, что не является намерением, отклоняется
 * до обращения к БД.
 */

describe("валидация входа боевого сервиса", () => {
  it("принимает ровно три известные карты", () => {
    expect(normalizeCards(["C005", "C016", "C006"])).toEqual(["C005", "C016", "C006"]);
    expect(() => normalizeCards(["C005", "C016"])).toThrow(BattleError);
    expect(() => normalizeCards(["C005", "C016", "C006", "C012"])).toThrow(BattleError);
    expect(() => normalizeCards(["C005", "C005", "C006"])).toThrow(BattleError);
    expect(() => normalizeCards(["C999", "C016", "C006"])).toThrow(BattleError);
  });

  it("принимает только четыре вида действия и цель в форме uid", () => {
    expect(normalizeIntent({ kind: "attack", target: "1-0" })).toEqual({ kind: "attack", target: "1-0" });
    expect(normalizeIntent({ kind: "ability" })).toEqual({ kind: "ability" });
    expect(normalizeIntent({ kind: "defend" })).toEqual({ kind: "defend" });
    expect(normalizeIntent({ kind: "pass" })).toEqual({ kind: "pass" });
    expect(() => normalizeIntent({ kind: "special" })).toThrow(BattleError);
    expect(() => normalizeIntent({ kind: "attack", target: "enemy" })).toThrow(BattleError);
    expect(() => normalizeIntent({ kind: "pass", target: "1-0" })).toThrow(BattleError);
  });

  it("не принимает неизвестный режим", () => {
    expect(normalizeMode("pve")).toBe("pve");
    expect(normalizeMode("pvp")).toBe("pvp");
    expect(() => normalizeMode("training")).toThrow(BattleError);
  });
});
