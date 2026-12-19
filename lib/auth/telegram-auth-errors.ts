/**
 * Машинно-читаемые коды ошибок входа через Telegram и пользовательские тексты.
 *
 * Модуль не тянет Node-модулей и `server-only`: его использует и серверный
 * маршрут авторизации, и клиентский провайдер, поэтому набор кодов и тексты
 * для пользователя не могут разойтись.
 */

export const TELEGRAM_AUTH_ERROR_CODES = [
  "init_data_missing",
  "init_data_invalid",
  "init_data_expired",
] as const;

export type TelegramAuthErrorCode = (typeof TELEGRAM_AUTH_ERROR_CODES)[number];

export function isTelegramAuthErrorCode(value: unknown): value is TelegramAuthErrorCode {
  return typeof value === "string" && (TELEGRAM_AUTH_ERROR_CODES as readonly string[]).includes(value);
}

/** Достаёт код из тела ответа `POST /api/auth/telegram`. */
export function readTelegramAuthErrorCode(body: unknown): TelegramAuthErrorCode | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const code = (body as { code?: unknown }).code;
  return isTelegramAuthErrorCode(code) ? code : null;
}

/** Тексты серверных ответов: без токенов, подписей и деталей проверки. */
export const TELEGRAM_INIT_DATA_ERROR_MESSAGES: Record<TelegramAuthErrorCode, string> = {
  init_data_missing: "Telegram authentication data is required.",
  init_data_invalid: "Telegram authentication data is invalid.",
  init_data_expired: "Telegram authentication data is expired.",
};

export type TelegramAuthErrorInfo = {
  /** `null` — неизвестная ошибка (сеть, 5xx, неожиданный ответ). */
  code: TelegramAuthErrorCode | null;
  message: string;
  hint?: string;
  /** Есть ли смысл повторять запрос с теми же данными Telegram. */
  canRetry: boolean;
};

export const TELEGRAM_AUTH_ERROR_INFO: Record<TelegramAuthErrorCode, TelegramAuthErrorInfo> = {
  init_data_expired: {
    code: "init_data_expired",
    message: "Сессия входа устарела. Закройте и заново откройте приложение через Telegram",
    hint: "Повторная попытка не обновит данные Telegram: срок действия продлевает только само приложение Telegram.",
    canRetry: false,
  },
  init_data_invalid: {
    code: "init_data_invalid",
    message: "Не удалось подтвердить вход через Telegram. Закройте и заново откройте приложение через Telegram",
    hint: "Данные входа не совпали с подписью, поэтому повтор того же запроса не поможет.",
    canRetry: false,
  },
  init_data_missing: {
    code: "init_data_missing",
    message: "Игра открыта без данных Telegram. Откройте приложение через Telegram, чтобы войти",
    canRetry: true,
  },
};

export const UNKNOWN_TELEGRAM_AUTH_ERROR_INFO: TelegramAuthErrorInfo = {
  code: null,
  message: "Не удалось выполнить вход. Попробуйте ещё раз",
  canRetry: true,
};

export function telegramAuthErrorInfo(code: TelegramAuthErrorCode | null | undefined): TelegramAuthErrorInfo {
  return code ? TELEGRAM_AUTH_ERROR_INFO[code] : UNKNOWN_TELEGRAM_AUTH_ERROR_INFO;
}
