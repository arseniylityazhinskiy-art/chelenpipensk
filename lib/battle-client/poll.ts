/**
 * Политика опроса состояния боя.
 *
 * PvP меняется на сервере без участия игрока (ход соперника), поэтому экран
 * периодически перечитывает состояние. Правила простые и проверяемые:
 *   • PvE не опрашиваем вообще — сервер доигрывает ИИ в том же ответе;
 *   • ожидание соперника — реже, идущий бой — чаще;
 *   • после своего хода один быстрый догон, чтобы подхватить ответ ИИ;
 *   • при ошибках интервал растёт (2 → 4 → 8 с, максимум 15), при успехе сбрасывается;
 *   • скрытая вкладка не тратит запросы.
 */
import type { BattleStatus } from "./types";

export const POLL_INTERVALS_MS = {
  /** Ожидание второго игрока: важна не скорость, а запас времени. */
  waiting: 3000,
  /** Идущий PvP: ждём хода соперника. */
  active: 2500,
  /** Один догон сразу после своего хода (PvE отвечает ИИ). */
  afterMove: 600,
  /** Потолок backoff при ошибках сети. */
  maxBackoff: 15000,
} as const;

/** Нужно ли опрашивать сервер в этом состоянии партии. */
export function shouldPoll(status: BattleStatus | null | undefined, hidden = false): boolean {
  if (hidden) return false;
  return status === "waiting" || status === "active";
}

/** Базовый интервал для состояния (PvE не опрашивается). */
export function pollInterval(status: BattleStatus | null | undefined): number | null {
  if (status === "waiting") return POLL_INTERVALS_MS.waiting;
  if (status === "active") return POLL_INTERVALS_MS.active;
  return null;
}

/** Задержка перед следующим запросом с учётом числа ошибок подряд. */
export function nextPollDelay(
  status: BattleStatus | null | undefined,
  failures = 0,
  hidden = false,
): number | null {
  if (!shouldPoll(status, hidden)) return null;
  const base = pollInterval(status);
  if (base === null) return null;
  if (failures <= 0) return base;
  return Math.min(base * 2 ** Math.min(failures, 3), POLL_INTERVALS_MS.maxBackoff);
}

/** Интервал ожидания для экрана «ждём соперника» в секундах (для подписи). */
export function pollIntervalSeconds(status: BattleStatus | null | undefined): number | null {
  const interval = pollInterval(status);
  return interval === null ? null : Math.round(interval / 100) / 10;
}
