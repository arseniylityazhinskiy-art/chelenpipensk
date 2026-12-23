import { describe, expect, it } from "vitest";
import { battleErrorInfo } from "@/lib/battle-client/errors";

/**
 * Ошибки боевого API: интерфейс должен объяснять причину по-русски и говорить,
 * что делать дальше. Проверяем не формулировки целиком, а поведение:
 * известный код → понятное сообщение, сеть → повтор, 401 → вход.
 */
describe("тексты ошибок боя", () => {
  it("переводит известные коды в сообщения с подсказкой", () => {
    const inProgress = battleErrorInfo("in-progress", 409);
    expect(inProgress.message).toContain("незавершённый");
    expect(inProgress.hint).not.toBeNull();
    expect(inProgress.retryable).toBe(false);
    expect(inProgress.refresh).toBe(true);

    const notYourTurn = battleErrorInfo("not-your-turn", 409);
    expect(notYourTurn.refresh).toBe(true);
    expect(notYourTurn.hint).toContain("своего хода");
  });

  it("подставляет актуальный ход при stale-turn", () => {
    const info = battleErrorInfo("stale-turn", 409, { turnNo: 12 });
    expect(info.hint).toContain("12");
    expect(info.refresh).toBe(true);
  });

  it("показывает причину сервера для недоступного действия", () => {
    const cooldown = battleErrorInfo("invalid-move", 400, { reason: "Способность на перезарядке" });
    expect(cooldown.hint).toBe("Способность на перезарядке");
    expect(cooldown.refresh).toBe(true);
    const target = battleErrorInfo("invalid-move", 400, { reason: "Цель должна быть живым противником" });
    expect(target.hint).toBe("Цель должна быть живым противником");
  });

  it("показывает причину сервера для invalid-team", () => {
    const info = battleErrorInfo("invalid-team", 400, { reason: "карты должны быть в колоде игрока" });
    expect(info.hint).toBe("карты должны быть в колоде игрока");
  });

  it("различает сеть, сервер и отсутствие сессии", () => {
    expect(battleErrorInfo(undefined, 0).retryable).toBe(true);
    expect(battleErrorInfo(null, 500).retryable).toBe(true);
    expect(battleErrorInfo(null, 401).message).toContain("Telegram");
    expect(battleErrorInfo("no-waiting-battle", 404).message).toContain("никто не ждёт");
  });
});
