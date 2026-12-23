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
  const query = search.startsWith("?") ? search.slice(1) : search;
  for (const pair of query.split("&")) {
    if (!pair) continue;
    const [rawKey, rawValue = ""] = pair.split("=");
    if (decodeURIComponent(rawKey) !== "battle") continue;
    const value = decodeURIComponent(rawValue);
    // Пустой или битый параметр не отменяет разбор start_param: Telegram
    // дописывает `?battle=` к ссылке сам, и это не должно ломать приглашение.
    if (isBattleId(value)) return value.toLowerCase();
  }

  if (typeof startParam === "string" && startParam.startsWith(START_PARAM_PREFIX)) {
    const value = startParam.slice(START_PARAM_PREFIX.length);
    return isBattleId(value) ? value.toLowerCase() : null;
  }

  return null;
}

/** Ссылка вида `https://host/?battle=<uuid>` без хвостовых слэшей в origin. */
export function buildBattleInviteLink(origin: string, battleId: string): string {
  const base = origin.replace(/\/+$/, "");
  return `${base}/?battle=${battleId}`;
}

/** Ссылка «поделиться» для Telegram; текст короткий, чтобы влезал в превью. */
export function buildTelegramShareLink(inviteUrl: string, text = "Вызываю тебя на бой в «ЧленПипенске»!"): string {
  return `https://t.me/share/url?url=${encodeURIComponent(inviteUrl)}&text=${encodeURIComponent(text)}`;
}

/** Адрес для кнопки «Открыть бой» внутри мини-приложения. */
export function battlePath(battleId: string): string {
  return `/?battle=${battleId}`;
}
