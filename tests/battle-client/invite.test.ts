import { afterEach, describe, expect, it, vi } from "vitest";
import {
  battlePath,
  privateInvitesEnabled, telegramInvitation,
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

afterEach(() => vi.unstubAllEnvs());

it("не отправляет веб-адрес или неподтверждённый адрес бота", () => {
  vi.stubEnv("NEXT_PUBLIC_TELEGRAM_BOT_USERNAME", "");
  vi.stubEnv("NEXT_PUBLIC_PRIVATE_PVP_ENABLED", "true");
  expect(privateInvitesEnabled()).toBe(false);
  expect(buildTelegramShareLink(ID)).toBe("");
  expect(parseBattleInvite(`?tgWebAppStartParam=battle_${ID}&tgWebAppStartParam=other`)).toBeNull();
});

it("разделяет публичную ссылку и включение приватных вызовов", () => {
  vi.stubEnv("NEXT_PUBLIC_TELEGRAM_BOT_USERNAME", "ChelenPipenskBot");
  vi.stubEnv("NEXT_PUBLIC_TELEGRAM_APP_SHORT_NAME", "");
  vi.stubEnv("NEXT_PUBLIC_PRIVATE_PVP_ENABLED", undefined);
  expect(privateInvitesEnabled()).toBe(false);
  const url = `https://t.me/ChelenPipenskBot?startapp=battle_${ID}`;
  expect(telegramInvitation(ID)).toBe(url);
  expect(buildTelegramShareLink("https://game.example/?battle=" + ID)).toBe("");
  const share = new URL(buildTelegramShareLink(ID, "Бой & +"));
  expect(share.searchParams.get("url")).toBe(url);
  expect(share.searchParams.get("text")).toBe("Бой & +");
  expect(battlePath(ID)).toBe(`/?battle=${ID}`);
  vi.stubEnv("NEXT_PUBLIC_PRIVATE_PVP_ENABLED", "true");
  expect(privateInvitesEnabled()).toBe(true);
  vi.stubEnv("NEXT_PUBLIC_TELEGRAM_APP_SHORT_NAME", "duel");
  expect(telegramInvitation(ID)).toBe(`https://t.me/ChelenPipenskBot/duel?startapp=battle_${ID}`);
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
