import { describe, expect, it, vi } from "vitest";

// `lib/battle/service.ts` помечен `server-only` и тянет пул БД. Для проверки
// одних лишь констант награды достаточно заглушек: ни один запрос не выполняется.
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({ getPool: vi.fn() }));

import { BATTLE_XP } from "@/lib/battle/service";

/**
 * Награда за бой — утверждённое владельцем правило: победа 30, ничья 25,
 * поражение 20 XP.
 *
 * Тест фиксирует именно числа, а не их соотношения: любое изменение баланса
 * награды должно быть осознанным решением владельца, а не побочным эффектом
 * правки кода.
 */
describe("BATTLE_XP — утверждённые значения награды", () => {
  it("начисляет 30 за победу, 25 за ничью и 20 за поражение", () => {
    expect(BATTLE_XP.win).toBe(30);
    expect(BATTLE_XP.draw).toBe(25);
    expect(BATTLE_XP.loss).toBe(20);
  });

  it("держит порядок «победа > ничья > поражение» и награду за проигрыш меньше победы", () => {
    expect(BATTLE_XP.win).toBeGreaterThan(BATTLE_XP.draw);
    expect(BATTLE_XP.draw).toBeGreaterThan(BATTLE_XP.loss);
    expect(BATTLE_XP.loss).toBeGreaterThan(0);
  });

});
