import { describe, expect, it } from "vitest";
import {
  battlePath,
  buildBattleInviteLink,
  buildTelegramShareLink,
  isBattleId,
  miniAppUrl,
  parseBattleInvite,
} from "@/lib/battle-client/invite";

/**
 * Приглашение в PvP ссылкой: `?battle=<uuid>` и Telegram `startapp=battle_<uuid>`.
 * Разбор строгий — всё, что не UUID, игнорируется, доступ всё равно проверяет сервер.
 */
const ID = "3b3e9a2f-0c1d-4a5e-8f7b-2a1c9d8e7f60";

describe("разбор приглашения", () => {
  it("достаёт идентификатор из адресной строки", () => {
    expect(parseBattleInvite(`?battle=${ID}`)).toBe(ID);
    expect(parseBattleInvite(`?foo=1&battle=${ID}&bar=2`)).toBe(ID);
    expect(parseBattleInvite(`?battle=${ID.toUpperCase()}`)).toBe(ID);
    expect(parseBattleInvite(`?battle=${encodeURIComponent(ID)}`)).toBe(ID);
  });

  it("понимает Telegram start_param", () => {
    expect(parseBattleInvite("", `battle_${ID}`)).toBe(ID);
    expect(parseBattleInvite("?battle=", `battle_${ID}`)).toBe(ID);
    expect(parseBattleInvite("", "invite_123")).toBeNull();
  });

  it("игнорирует мусор вместо идентификатора", () => {
    expect(parseBattleInvite("?battle=abc")).toBeNull();
    expect(parseBattleInvite("?battle=")).toBeNull();
    expect(parseBattleInvite("")).toBeNull();
    expect(parseBattleInvite("?other=1")).toBeNull();
    expect(isBattleId("3b3e9a2f")).toBe(false);
    expect(isBattleId(42)).toBe(false);
  });
});

describe("ссылки для приглашения", () => {
  it("собирает ссылку без двойных слэшей", () => {
    expect(buildBattleInviteLink("https://game.example/", ID)).toBe(`https://game.example/?battle=${ID}`);
    expect(buildBattleInviteLink("https://game.example", ID)).toBe(`https://game.example/?battle=${ID}`);
  });

  it("кодирует ссылку для Telegram и внутренний путь", () => {
    const share = buildTelegramShareLink(`https://game.example/?battle=${ID}`);
    expect(share.startsWith("https://t.me/share/url?url=")).toBe(true);
    expect(share).toContain(encodeURIComponent("https://game.example/?battle="));
    expect(battlePath(ID)).toBe(`/?battle=${ID}`);
  });
});

it("разрешает только адрес Mini App и безопасно читает startapp", () => {
  expect(miniAppUrl("MyGameBot","")).toBe("https://t.me/MyGameBot");
  expect(miniAppUrl("MyGameBot","duel")).toBe("https://t.me/MyGameBot/duel");
  expect(miniAppUrl("evil.net/Bot","")).toBeNull();
  expect(miniAppUrl("MyGameBot","../foo")).toBeNull();
  expect(parseBattleInvite("?battle=%ZZ")).toBeNull();
  expect(parseBattleInvite("?tgWebAppStartParam=battle_"+ID)).toBe(ID);
  expect(parseBattleInvite("", "battle_"+ID+"/more")).toBeNull();
});
