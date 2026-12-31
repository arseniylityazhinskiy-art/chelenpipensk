/**
 * Приглашение в PvP-бой ссылкой.
 *
 * Два формата, оба ведут к одной партии:
 *   • `https://<host>/?battle=<uuid>` — обычная ссылка (открывается и в браузере);
 *   • `startapp=battle_<uuid>` — параметр Telegram Mini App (когда открывают из чата).
 *
 * Разбор строгий: пускаем только UUID в нижнем/верхнем регистре, всё остальное
 * возвращает null. Это не проверка доступа — её всё равно делает сервер, — а
 * способ не тащить в интерфейс мусор из адресной строки.
 */

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const START_PARAM_PREFIX = "battle_";

export function isBattleId(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

/**
 * Достаёт идентификатор партии из параметров.
 * `search` — `window.location.search` (`?battle=…`), `startParam` — `initDataUnsafe.start_param`.
 */
export function parseBattleInvite(search: string, startParam?: string | null): string | null {
  const params = new URLSearchParams(search);
  const starts = params.getAll("tgWebAppStartParam");
  if (!startParam && starts.length > 1) return null;
  const start = startParam || starts[0];
  if (start?.startsWith(START_PARAM_PREFIX)) {
    const value = start.slice(START_PARAM_PREFIX.length);
    return isBattleId(value) ? value.toLowerCase() : null;
  }
  const values = params.getAll("battle");
  return values.length === 1 && isBattleId(values[0]) ? values[0].toLowerCase() : null;
}

export function readInvite() {
  if (typeof window === "undefined") return null;
  const telegram = (window as Window & {
    Telegram?: { WebApp?: { initDataUnsafe?: { start_param?: unknown } } }
  }).Telegram;
  const start = telegram?.WebApp?.initDataUnsafe?.start_param;
  return parseBattleInvite(window.location.search, typeof start === "string" ? start : null);
}

export function miniAppUrl(bot = process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME,
  app = process.env.NEXT_PUBLIC_TELEGRAM_APP_SHORT_NAME ?? "") {
  if (!bot || !/^[a-z][a-z0-9_]{1,28}bot$/i.test(bot)) return null;
  if (app && !/^[a-z0-9_]{3,30}$/i.test(app)) return null;
  return "https://t.me/" + bot + (app ? "/" + app : "");
}

// Creating private matches requires a separate rollout after old queues are retired.
export function privateInvitesEnabled(): boolean {
  return process.env.NEXT_PUBLIC_PRIVATE_PVP_ENABLED === "true" && !!miniAppUrl();
}

export function telegramInvitation(id: string) {
  const base = miniAppUrl();
  return base && isBattleId(id) ? base + "?startapp=battle_" + id : "";
}

export const inviteLabels = {
  open: "Тебя вызывают на PvP-бой",
  cancelled: "Вызов отменён",
  expired: "Срок вызова истёк",
  taken: "Вызов уже принят",
  own: "Это твой вызов",
  missing: "Вызов не найден",
};

/** Share only canonical Telegram launches, never the current browser origin. */
export function buildTelegramShareLink(id: string, text = "Вызываю тебя на бой в «ЧленПипенске»!"): string {
  const inviteUrl = telegramInvitation(id);
  if (!inviteUrl) return "";
  return `https://t.me/share/url?url=${encodeURIComponent(inviteUrl)}&text=${encodeURIComponent(text)}`;
}

/** Адрес для кнопки «Открыть бой» внутри мини-приложения. */
export function battlePath(battleId: string): string {
  return `/?battle=${battleId}`;
}
