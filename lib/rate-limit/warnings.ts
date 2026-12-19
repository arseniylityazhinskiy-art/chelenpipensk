/**
 * Повторяющиеся предупреждения о конфигурации ограничения частоты запросов.
 *
 * Модуль не тянет ни Node-модулей, ни `server-only`: его импортирует
 * `instrumentation.ts`, который Next.js собирает и для edge-рантайма.
 * Состояние лежит на `globalThis`, поэтому счётчик «не чаще раза в 60 секунд»
 * не сбрасывается при горячей перезагрузке Next.js.
 */

export const RATE_LIMIT_WARNING_INTERVAL_MS = 60_000;

declare global {
  // Keep the warning cadence stable across Next.js development hot reloads.
  var rateLimitWarningTimestamps: Record<string, number> | undefined;
}

/**
 * Пишет предупреждение не чаще одного раза в `RATE_LIMIT_WARNING_INTERVAL_MS`
 * на процесс. Возвращает `true`, если сообщение действительно было записано.
 */
export function warnRateLimitOnce(key: string, message: string, now: number = Date.now()): boolean {
  const timestamps = (globalThis.rateLimitWarningTimestamps ??= {});
  const lastWarnedAt = timestamps[key] ?? 0;
  if (now - lastWarnedAt < RATE_LIMIT_WARNING_INTERVAL_MS) return false;

  timestamps[key] = now;
  console.warn(message);
  return true;
}

/** Сбрасывает состояние предупреждений (только для тестов). */
export function resetRateLimitWarningTimestamps(): void {
  globalThis.rateLimitWarningTimestamps = {};
}
