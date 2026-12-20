import { describe, expect, it } from "vitest";
import { battleCardOf, battleCardOfCharacter, battleTeamFromCardIds, specOfCardId, teamCardIds } from "@/lib/battle";
import { CARD_BY_ID } from "@/lib/battle/config";

/**
 * Правила состава: команда собирается из реальных карт колоды.
 *
 * Эти проверки — фундамент серверной валидации: клиент будет присылать только
 * идентификаторы карт, а состав, уникальность персонажей и роли проверяет
 * сервер.
 */

describe("состав боя из карт каталога", () => {
  it("карта каталога превращается в бойца с тем же персонажем", () => {
    const spec = specOfCardId("C001");
    expect(spec.cardId).toBe("C001");
    expect(spec.characterId).toBe("sergey_feoktistov");
    expect(battleCardOf("C001").name).toBe("А я тебе говорю!");
  });

  it("неизвестная карта отклоняется", () => {
    expect(() => specOfCardId("C999")).toThrow(/Неизвестная боевая карта/);
    expect(() => battleCardOf("v3:sergey_feoktistov:common")).toThrow();
  });

  it("battleCardOfCharacter находит карту по персонажу и редкости", () => {
    const card = battleCardOfCharacter("sergey_feoktistov", "legendary");
    expect(card.rarity).toBe("legendary");
    expect(card.characterId).toBe("sergey_feoktistov");
    expect(() => battleCardOfCharacter("sergey_feoktistov", "mythic" as never)).toThrow();
  });

  it("собирает команду из трёх карт разных персонажей", () => {
    const team = battleTeamFromCardIds(["C001", "C006", "C011"]);
    expect(teamCardIds(team)).toEqual(["C001", "C006", "C011"]);
    expect(team.map((spec) => CARD_BY_ID[spec.cardId].characterId)).toEqual([
      "sergey_feoktistov",
      "nikita_yudaev",
      "gleb_kozlenko",
    ]);
  });

  it("отклоняет команду не из трёх карт", () => {
    expect(() => battleTeamFromCardIds(["C001"])).toThrow(/нужно 3/);
    expect(() => battleTeamFromCardIds(["C001", "C006", "C011", "C016"])).toThrow(/нужно 3/);
  });

  it("отклоняет повтор карты и двух карт одного персонажа", () => {
    expect(() => battleTeamFromCardIds(["C001", "C001", "C006"])).toThrow(/повторяются/);
    expect(() => battleTeamFromCardIds(["C001", "C002", "C006"])).toThrow(/уже есть в команде/);
  });

  it("отклоняет карту, которой игрок не владеет", () => {
    expect(() => battleTeamFromCardIds(["C001", "C006", "C011"], { ownedCardIds: ["C001", "C006"] })).toThrow(
      /не принадлежит игроку/,
    );
    expect(() =>
      battleTeamFromCardIds(["C001", "C006", "C011"], { ownedCardIds: ["C001", "C006", "C011"] }),
    ).not.toThrow();
  });

  it("соблюдает ограничение «не больше двух карт одной роли»", () => {
    // Штурмовики: gleb_kozlenko (C011), anatoly_losev (C026), anton_mosalev (C031).
    expect(() => battleTeamFromCardIds(["C011", "C026", "C031"])).toThrow(/больше 2 карт роли striker/);
    expect(battleTeamFromCardIds(["C011", "C026", "C001"])).toHaveLength(3);
  });
});
