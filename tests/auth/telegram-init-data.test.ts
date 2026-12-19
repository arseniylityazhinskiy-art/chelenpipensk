import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import {
  MAX_FUTURE_CLOCK_SKEW_SECONDS,
  MAX_INIT_DATA_AGE_SECONDS,
  TelegramInitDataError,
  verifyTelegramInitData,
} from "@/lib/auth/telegram-init-data";

const testBotToken = "123456:unit-test-token";
const nowSeconds = 1_800_000_000;

function makeInitData(
  values: Record<string, string>,
  botToken = testBotToken,
): string {
  const dataCheckString = Object.entries(values)
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
  const secretKey = createHmac("sha256", "WebAppData").update(botToken).digest();
  const hash = createHmac("sha256", secretKey).update(dataCheckString).digest("hex");
  const params = new URLSearchParams(values);
  params.set("hash", hash);
  return params.toString();
}

function validFields(authDate = nowSeconds) {
  return {
    query_id: "AAExampleQuery",
    user: JSON.stringify({
      id: 987654321012,
      first_name: "Test",
      last_name: "Player",
      username: "test_player",
      photo_url: "https://t.me/i/userpic/320/test.jpg",
    }),
    auth_date: String(authDate),
  };
}

describe("Telegram Mini App initData verification", () => {
  it("matches a fixed HMAC-SHA-256 test vector", () => {
    const signedFixture =
      "auth_date=1760000000&user=%7B%22id%22%3A42%2C%22first_name%22%3A%22Ada%22%2C%22username%22%3A%22ada%22%7D&hash=93ead6bc86a5790a6b8f6c48f626eafd2a4b9f7a0ff331efec952babcd3ea1ec";

    expect(verifyTelegramInitData(signedFixture, testBotToken, 1_760_000_000)).toMatchObject({
      telegramId: "42",
      displayName: "Ada",
      username: "ada",
    });
  });

  it("verifies a valid HMAC and returns the signed player identity", () => {
    const identity = verifyTelegramInitData(makeInitData(validFields()), testBotToken, nowSeconds);

    expect(identity).toEqual({
      telegramId: "987654321012",
      username: "test_player",
      displayName: "Test Player",
      avatarUrl: "https://t.me/i/userpic/320/test.jpg",
    });
  });

  it("rejects modified data and a signature made with another bot token", () => {
    const signed = makeInitData(validFields());
    const modified = new URLSearchParams(signed);
    modified.set("user", JSON.stringify({ id: 111, first_name: "Forged" }));

    expect(() => verifyTelegramInitData(modified.toString(), testBotToken, nowSeconds))
      .toThrow(TelegramInitDataError);
    expect(() => verifyTelegramInitData(signed, "another-token", nowSeconds))
      .toThrow(TelegramInitDataError);
  });

  it("rejects absent, malformed, or duplicate integrity fields", () => {
    expect(() => verifyTelegramInitData("", testBotToken, nowSeconds)).toThrow(TelegramInitDataError);
    expect(() => verifyTelegramInitData("auth_date=1&hash=bad", testBotToken, nowSeconds))
      .toThrow(TelegramInitDataError);

    const signed = makeInitData(validFields());
    expect(() => verifyTelegramInitData(`${signed}&hash=${"0".repeat(64)}`, testBotToken, nowSeconds))
      .toThrow(TelegramInitDataError);
  });

  it("accepts the configured age and future skew boundaries", () => {
    expect(() => verifyTelegramInitData(
      makeInitData(validFields(nowSeconds - MAX_INIT_DATA_AGE_SECONDS)),
      testBotToken,
      nowSeconds,
    )).not.toThrow();

    expect(() => verifyTelegramInitData(
      makeInitData(validFields(nowSeconds + MAX_FUTURE_CLOCK_SKEW_SECONDS)),
      testBotToken,
      nowSeconds,
    )).not.toThrow();
  });

  it("rejects expired, too-far-future, and malformed auth_date values", () => {
    for (const authDate of [
      nowSeconds - MAX_INIT_DATA_AGE_SECONDS - 1,
      nowSeconds + MAX_FUTURE_CLOCK_SKEW_SECONDS + 1,
    ]) {
      expect(() => verifyTelegramInitData(makeInitData(validFields(authDate)), testBotToken, nowSeconds))
        .toThrow(TelegramInitDataError);
    }

    expect(() => verifyTelegramInitData(
      makeInitData({ ...validFields(), auth_date: "not-a-date" }),
      testBotToken,
      nowSeconds,
    )).toThrow(TelegramInitDataError);
  });

  it("rejects missing or invalid signed user data", () => {
    expect(() => verifyTelegramInitData(
      makeInitData({ auth_date: String(nowSeconds) }),
      testBotToken,
      nowSeconds,
    )).toThrow(TelegramInitDataError);
    expect(() => verifyTelegramInitData(
      makeInitData({ auth_date: String(nowSeconds), user: "not-json" }),
      testBotToken,
      nowSeconds,
    )).toThrow(TelegramInitDataError);
    expect(() => verifyTelegramInitData(
      makeInitData({ auth_date: String(nowSeconds), user: JSON.stringify({ id: 0, first_name: "" }) }),
      testBotToken,
      nowSeconds,
    )).toThrow(TelegramInitDataError);
  });
});

describe("машинно-читаемые коды ошибок initData", () => {
  function errorCodeOf(run: () => unknown): string | undefined {
    try {
      run();
    } catch (error) {
      return error instanceof TelegramInitDataError ? error.code : "unexpected-error-type";
    }
    return undefined;
  }

  it("возвращает отдельный код, когда данные отсутствуют", () => {
    expect(errorCodeOf(() => verifyTelegramInitData("", testBotToken, nowSeconds))).toBe("init_data_missing");
    expect(errorCodeOf(() => verifyTelegramInitData("   ", testBotToken, nowSeconds))).toBe("init_data_missing");
  });

  it("возвращает отдельный код при неверной подписи или изменённых данных", () => {
    const signed = makeInitData(validFields());
    const modified = new URLSearchParams(signed);
    modified.set("user", JSON.stringify({ id: 111, first_name: "Forged" }));

    expect(errorCodeOf(() => verifyTelegramInitData(signed, "another-token", nowSeconds))).toBe("init_data_invalid");
    expect(errorCodeOf(() => verifyTelegramInitData(modified.toString(), testBotToken, nowSeconds))).toBe("init_data_invalid");
    expect(errorCodeOf(() => verifyTelegramInitData(`${signed}&hash=${"0".repeat(64)}`, testBotToken, nowSeconds)))
      .toBe("init_data_invalid");
    expect(errorCodeOf(() => verifyTelegramInitData("auth_date=1&hash=bad", testBotToken, nowSeconds)))
      .toBe("init_data_invalid");
  });

  it("возвращает отдельный код для просроченных данных с верной подписью", () => {
    expect(errorCodeOf(() => verifyTelegramInitData(
      makeInitData(validFields(nowSeconds - MAX_INIT_DATA_AGE_SECONDS - 1)),
      testBotToken,
      nowSeconds,
    ))).toBe("init_data_expired");
  });

  it("сохраняет границы времени 300 и 330 секунд", () => {
    expect(errorCodeOf(() => verifyTelegramInitData(
      makeInitData(validFields(nowSeconds - 300)),
      testBotToken,
      nowSeconds,
    ))).toBeUndefined();

    expect(errorCodeOf(() => verifyTelegramInitData(
      makeInitData(validFields(nowSeconds - 301)),
      testBotToken,
      nowSeconds,
    ))).toBe("init_data_expired");

    expect(errorCodeOf(() => verifyTelegramInitData(
      makeInitData(validFields(nowSeconds - 330)),
      testBotToken,
      nowSeconds,
    ))).toBe("init_data_expired");
  });

  it("считает данные из будущего и сломанный auth_date недействительными, а не просроченными", () => {
    expect(errorCodeOf(() => verifyTelegramInitData(
      makeInitData(validFields(nowSeconds + MAX_FUTURE_CLOCK_SKEW_SECONDS + 1)),
      testBotToken,
      nowSeconds,
    ))).toBe("init_data_invalid");

    expect(errorCodeOf(() => verifyTelegramInitData(
      makeInitData({ ...validFields(), auth_date: "not-a-date" }),
      testBotToken,
      nowSeconds,
    ))).toBe("init_data_invalid");

    expect(errorCodeOf(() => verifyTelegramInitData(
      makeInitData({ auth_date: String(nowSeconds) }),
      testBotToken,
      nowSeconds,
    ))).toBe("init_data_invalid");
  });

  it("проверяет подпись раньше срока действия и не даёт оракула", () => {
    const expired = makeInitData(validFields(nowSeconds - 10_000));
    const tampered = new URLSearchParams(expired);
    tampered.set("auth_date", String(nowSeconds - 10_000 + 1));

    // Подделка старой полезной нагрузки неотличима от подделки свежей.
    expect(errorCodeOf(() => verifyTelegramInitData(tampered.toString(), testBotToken, nowSeconds)))
      .toBe("init_data_invalid");
    expect(errorCodeOf(() => verifyTelegramInitData(expired, "another-token", nowSeconds)))
      .toBe("init_data_invalid");
  });

  it("не ослабляет криптографическую проверку и срок действия", () => {
    expect(MAX_INIT_DATA_AGE_SECONDS).toBe(300);
    expect(MAX_FUTURE_CLOCK_SKEW_SECONDS).toBe(30);

    // Подпись всё ещё сравнивается по HMAC-SHA-256 с timingSafeEqual.
    const identity = verifyTelegramInitData(makeInitData(validFields()), testBotToken, nowSeconds);
    expect(identity.telegramId).toBe("987654321012");
    const signed = new URLSearchParams(makeInitData(validFields()));
    signed.set("user", JSON.stringify({ id: 1, first_name: "Other" }));
    expect(errorCodeOf(() => verifyTelegramInitData(signed.toString(), testBotToken, nowSeconds)))
      .toBe("init_data_invalid");
  });
});
