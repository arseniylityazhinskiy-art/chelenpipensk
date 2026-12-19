import { describe, expect, it } from "vitest";
import {
  TELEGRAM_AUTH_ERROR_CODES,
  TELEGRAM_AUTH_ERROR_INFO,
  TELEGRAM_INIT_DATA_ERROR_MESSAGES,
  isTelegramAuthErrorCode,
  readTelegramAuthErrorCode,
  telegramAuthErrorInfo,
} from "@/lib/auth/telegram-auth-errors";

describe("коды ошибок входа через Telegram", () => {
  it("содержит ровно три кода", () => {
    expect(TELEGRAM_AUTH_ERROR_CODES).toEqual([
      "init_data_missing",
      "init_data_invalid",
      "init_data_expired",
    ]);
  });

  it("распознаёт только известные коды", () => {
    expect(isTelegramAuthErrorCode("init_data_expired")).toBe(true);
    expect(isTelegramAuthErrorCode("init_data_unknown")).toBe(false);
    expect(isTelegramAuthErrorCode(null)).toBe(false);
    expect(isTelegramAuthErrorCode(42)).toBe(false);
    expect(isTelegramAuthErrorCode("__proto__")).toBe(false);
  });

  it("достаёт код из тела ответа сервера", () => {
    expect(readTelegramAuthErrorCode({ error: "…", code: "init_data_missing" })).toBe("init_data_missing");
    expect(readTelegramAuthErrorCode({ error: "…", code: "unknown" })).toBeNull();
    expect(readTelegramAuthErrorCode({ error: "…" })).toBeNull();
    expect(readTelegramAuthErrorCode(null)).toBeNull();
    expect(readTelegramAuthErrorCode("init_data_expired")).toBeNull();
    expect(readTelegramAuthErrorCode(["init_data_expired"])).toBeNull();
  });

  it("не раскрывает деталей в серверных сообщениях", () => {
    for (const message of Object.values(TELEGRAM_INIT_DATA_ERROR_MESSAGES)) {
      expect(message).not.toMatch(/hash|signature|token|hmac/i);
    }
  });
});

describe("пользовательские сообщения по коду ошибки", () => {
  it("объясняет истёкшую сессию и предлагает переоткрыть Mini App", () => {
    const info = telegramAuthErrorInfo("init_data_expired");

    expect(info.message).toBe(
      "Сессия входа устарела. Закройте и заново откройте приложение через Telegram",
    );
    expect(info.hint).toMatch(/данные Telegram/i);
    // Повтор со старыми данными бесполезен — кнопки повтора быть не должно.
    expect(info.canRetry).toBe(false);
  });

  it("объясняет отсутствующие данные и разрешает повтор", () => {
    const info = telegramAuthErrorInfo("init_data_missing");

    expect(info.message).toMatch(/Откройте приложение через Telegram/);
    expect(info.canRetry).toBe(true);
  });

  it("объясняет недействительные данные без кнопки повтора", () => {
    const info = telegramAuthErrorInfo("init_data_invalid");

    expect(info.message).toMatch(/заново откройте приложение через Telegram/);
    expect(info.canRetry).toBe(false);
  });

  it("даёт нейтральное сообщение для неизвестной ошибки", () => {
    const info = telegramAuthErrorInfo(null);

    expect(info.code).toBeNull();
    expect(info.canRetry).toBe(true);
    expect(info.message).not.toMatch(/init_data/);
  });

  it("каждому коду соответствует своё сообщение", () => {
    const messages = TELEGRAM_AUTH_ERROR_CODES.map((code) => TELEGRAM_AUTH_ERROR_INFO[code].message);
    expect(new Set(messages).size).toBe(TELEGRAM_AUTH_ERROR_CODES.length);
  });
});
