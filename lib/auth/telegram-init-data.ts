import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

export const MAX_INIT_DATA_AGE_SECONDS = 5 * 60;
export const MAX_FUTURE_CLOCK_SKEW_SECONDS = 30;
const MAX_INIT_DATA_LENGTH = 16_384;

export type TelegramPlayerIdentity = {
  telegramId: string;
  username: string | null;
  displayName: string;
  avatarUrl: string | null;
};

export class TelegramInitDataError extends Error {
  constructor() {
    super("Telegram authentication data is invalid or expired.");
    this.name = "TelegramInitDataError";
  }
}

function invalidInitData(): never {
  throw new TelegramInitDataError();
}

export function verifyTelegramInitData(
  initData: string,
  botToken: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): TelegramPlayerIdentity {
  if (
    !botToken ||
    !initData ||
    initData.length > MAX_INIT_DATA_LENGTH ||
    !Number.isSafeInteger(nowSeconds)
  ) {
    return invalidInitData();
  }

  const params = new URLSearchParams(initData);
  const fields = new Map<string, string>();

  for (const [key, value] of params) {
    if (fields.has(key)) return invalidInitData();
    fields.set(key, value);
  }

  const receivedHash = fields.get("hash");
  if (!receivedHash || !/^[a-f\d]{64}$/i.test(receivedHash)) {
    return invalidInitData();
  }

  fields.delete("hash");
  const dataCheckString = [...fields.entries()]
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");

  const secretKey = createHmac("sha256", "WebAppData").update(botToken).digest();
  const expectedHash = createHmac("sha256", secretKey).update(dataCheckString).digest();
  const actualHash = Buffer.from(receivedHash, "hex");

  if (actualHash.length !== expectedHash.length || !timingSafeEqual(actualHash, expectedHash)) {
    return invalidInitData();
  }

  const authDateValue = fields.get("auth_date");
  if (!authDateValue || !/^\d+$/.test(authDateValue)) return invalidInitData();

  const authDate = Number(authDateValue);
  if (!Number.isSafeInteger(authDate)) return invalidInitData();
  if (authDate > nowSeconds + MAX_FUTURE_CLOCK_SKEW_SECONDS) return invalidInitData();
  if (nowSeconds - authDate > MAX_INIT_DATA_AGE_SECONDS) return invalidInitData();

  const userValue = fields.get("user");
  if (!userValue) return invalidInitData();

  let user: unknown;
  try {
    user = JSON.parse(userValue);
  } catch {
    return invalidInitData();
  }

  if (!user || typeof user !== "object" || Array.isArray(user)) return invalidInitData();

  const telegramUser = user as {
    id?: unknown;
    first_name?: unknown;
    last_name?: unknown;
    username?: unknown;
    photo_url?: unknown;
  };

  if (
    typeof telegramUser.id !== "number" ||
    !Number.isSafeInteger(telegramUser.id) ||
    telegramUser.id <= 0 ||
    telegramUser.id > 2 ** 52 - 1 ||
    typeof telegramUser.first_name !== "string" ||
    !telegramUser.first_name.trim() ||
    telegramUser.first_name.length > 128 ||
    (telegramUser.last_name !== undefined &&
      (typeof telegramUser.last_name !== "string" || telegramUser.last_name.length > 128)) ||
    (telegramUser.username !== undefined &&
      (typeof telegramUser.username !== "string" || telegramUser.username.length > 64)) ||
    (telegramUser.photo_url !== undefined &&
      (typeof telegramUser.photo_url !== "string" || telegramUser.photo_url.length > 2048))
  ) {
    return invalidInitData();
  }

  const lastName = typeof telegramUser.last_name === "string" ? telegramUser.last_name.trim() : "";
  const photoUrl = typeof telegramUser.photo_url === "string" ? telegramUser.photo_url : null;

  if (photoUrl) {
    try {
      if (new URL(photoUrl).protocol !== "https:") return invalidInitData();
    } catch {
      return invalidInitData();
    }
  }

  return {
    telegramId: String(telegramUser.id),
    username: typeof telegramUser.username === "string" ? telegramUser.username : null,
    displayName: [telegramUser.first_name.trim(), lastName].filter(Boolean).join(" "),
    avatarUrl: photoUrl,
  };
}
