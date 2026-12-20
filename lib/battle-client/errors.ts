/**
 * Тексты ошибок боевого API на русском.
 *
 * Сервер отдаёт машинный `code` (и иногда `reason` / `turnNo`); интерфейс
 * переводит его в понятное сообщение и подсказку. Никакой игровой логики здесь
 * нет — только словарь и признак «что делать дальше».
 */

export type BattleErrorInfo = {
  /** Что показать игроку. */
  message: string;
  /** Что сделать: подсказка под сообщением. */
  hint: string | null;
  /** Есть ли смысл повторять тот же запрос. */
  retryable: boolean;
  /** Нужно ли перечитать состояние боя. */
  refresh: boolean;
};

export type BattleErrorDetails = {
  reason?: string;
  turnNo?: number;
};

const BY_CODE: Record<string, BattleErrorInfo> = {
  "invalid-mode": {
    message: "Такого режима боя нет.",
    hint: "Выбери PvE или PvP.",
    retryable: false,
    refresh: false,
  },
  "invalid-team": {
    message: "Состав не проходит правила боя.",
    hint: "Нужно три карты из колоды: три разных персонажа и не больше двух карт одной роли.",
    retryable: false,
    refresh: false,
  },
  "invalid-move": {
    message: "Это действие сейчас недоступно.",
    hint: "Проверь очередь хода, цель и перезарядку способности.",
    retryable: false,
    refresh: true,
  },
  "invalid-request": {
    message: "Запрос не принят сервером.",
    hint: "Обнови состояние боя и попробуй ещё раз.",
    retryable: false,
    refresh: true,
  },
  "not-a-participant": {
    message: "Ты не участник этого боя.",
    hint: "Открой свой текущий бой на арене.",
    retryable: false,
    refresh: false,
  },
  "not-found": {
    message: "Бой не найден.",
    hint: "Возможно, ссылка устарела или партия уже удалена.",
    retryable: false,
    refresh: false,
  },
  "no-waiting-battle": {
    message: "Сейчас никто не ждёт соперника.",
    hint: "Создай свой вызов — как только кто-то захочет бой, партия начнётся.",
    retryable: false,
    refresh: false,
  },
  "in-progress": {
    message: "У тебя уже есть незавершённый бой.",
    hint: "Заверши или отмени его, прежде чем начинать новый.",
    retryable: false,
    refresh: true,
  },
  "not-started": {
    message: "Бой ещё не начался.",
    hint: "Ждём соперника — страница обновится сама.",
    retryable: false,
    refresh: true,
  },
  finished: {
    message: "Бой уже завершён.",
    hint: "Итог и награда — на экране результата.",
    retryable: false,
    refresh: true,
  },
  expired: {
    message: "Время боя истекло.",
    hint: "Опыт за такой бой не начисляется.",
    retryable: false,
    refresh: true,
  },
  "not-your-turn": {
    message: "Сейчас ход соперника.",
    hint: "Дождись своего хода — экран обновится сам.",
    retryable: false,
    refresh: true,
  },
  "stale-turn": {
    message: "Бой ушёл вперёд.",
    hint: "Состояние обновлено, попробуй ход ещё раз.",
    retryable: false,
    refresh: true,
  },
};

const NETWORK: BattleErrorInfo = {
  message: "Нет связи с сервером.",
  hint: "Проверь интернет и повтори попытку.",
  retryable: true,
  refresh: false,
};

const SERVER: BattleErrorInfo = {
  message: "Сервер боёв временно недоступен.",
  hint: "Попробуй через несколько секунд.",
  retryable: true,
  refresh: false,
};

const UNAUTHORIZED: BattleErrorInfo = {
  message: "Нужно войти через Telegram.",
  hint: "Открой игру из Telegram — вход выполнится автоматически.",
  retryable: false,
  refresh: false,
};

/**
 * Переводит ответ API в понятную ошибку.
 * `code === undefined` — сеть/таймаут, `code === null` — 5xx без тела.
 */
export function battleErrorInfo(
  code: string | null | undefined,
  status = 0,
  details: BattleErrorDetails = {},
): BattleErrorInfo {
  if (code === undefined) return NETWORK;
  if (status === 401 || status === 403) return UNAUTHORIZED;
  const known = code ? BY_CODE[code] : undefined;
  if (!known) return status >= 500 || status === 0 ? SERVER : { ...SERVER, retryable: false };

  if (code === "stale-turn" && typeof details.turnNo === "number") {
    return { ...known, hint: `Состояние обновлено (ход ${details.turnNo}), попробуй ещё раз.` };
  }
  if (code === "invalid-move" && details.reason === "способность недоступна") {
    return {
      ...known,
      message: "Способность ещё перезаряжается.",
      hint: "Используй базовую атаку или подожди восстановления.",
    };
  }
  if (code === "invalid-move" && details.reason === "недопустимая цель") {
    return {
      ...known,
      message: "Эту цель выбрать нельзя.",
      hint: "Провокация заставляет бить другого бойца — выбери цель из подсвеченных.",
    };
  }
  if (code === "invalid-team" && details.reason) {
    return { ...known, hint: details.reason };
  }
  return known;
}
