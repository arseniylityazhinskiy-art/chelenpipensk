/**
 * Модель экрана боя: превращает ответ сервера в то, что рисует интерфейс.
 *
 * Здесь нет ни урона, ни бросков, ни очерёдности «по своим правилам»: очередь,
 * допустимые цели и доступность способности приходят с сервера, а модуль только
 * раскладывает их по карточкам и подписывает. Это позволяет проверять экран
 * unit-тестами без DOM и не дублировать боевую логику на клиенте.
 */
import { EFFECTS, ROLES, type EffectId, type Role } from "@/lib/battle/config";
import type {
  BattleFighter,
  BattleHistoryEntry,
  BattleLogEntry,
  BattleMode,
  BattleStatus,
  BattleView,
} from "./types";

export type EffectViewModel = {
  id: EffectId;
  name: string;
  description: string;
  kind: "buff" | "debuff";
  turns: number;
};

export type FighterViewModel = {
  uid: string;
  name: string;
  cardId: string;
  role: Role;
  roleName: string;
  hp: number;
  maxHp: number;
  hpPct: number;
  shield: number;
  alive: boolean;
  cooldown: number;
  effects: EffectViewModel[];
  /** Ходит прямо сейчас. */
  isActing: boolean;
  /** Доступен как цель базовой атаки (с учётом «Провокации»). */
  basicTarget: boolean;
  /** Доступен как цель способности. */
  specialTarget: boolean;
  /** Свой боец или соперника. */
  mine: boolean;
};

export type ActionAvailability = { enabled: boolean; reason: string | null };

export type BattleArenaModel = {
  mode: BattleMode;
  modeLabel: string;
  status: BattleStatus;
  statusLabel: string;
  round: number;
  turnNo: number;
  mine: FighterViewModel[];
  foe: FighterViewModel[];
  actingUid: string | null;
  myTurn: boolean;
  actions: { basic: ActionAvailability; special: ActionAvailability };
  targets: { basic: string[]; special: string[] };
  log: BattleLogEntry[];
};

const MODE_LABEL: Record<BattleMode, string> = { pve: "PvE · против ИИ", pvp: "PvP · два игрока" };

const STATUS_LABEL: Record<BattleStatus, string> = {
  waiting: "Ждём соперника",
  active: "Бой идёт",
  finished: "Бой завершён",
  abandoned: "Бой отменён",
  expired: "Время истекло",
};

export function modeLabel(mode: BattleMode): string {
  return MODE_LABEL[mode];
}

export function statusLabel(status: BattleStatus): string {
  return STATUS_LABEL[status];
}

export function hpPercent(hp: number, maxHp: number): number {
  if (maxHp <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((hp / maxHp) * 100)));
}

/** Своя и чужая команды в порядке «мой состав сверху» независимо от стороны. */
export function teamSides(view: BattleView): { mine: BattleFighter[]; foe: BattleFighter[] } {
  return view.you.side === 0
    ? { mine: view.teams.a, foe: view.teams.b }
    : { mine: view.teams.b, foe: view.teams.a };
}

export function isMyTurn(view: BattleView): boolean {
  return view.status === "active" && view.turn !== null && view.turn.side === view.you.side;
}

function effectView(effect: { id: EffectId; turns: number }): EffectViewModel {
  const known = EFFECTS[effect.id];
  return {
    id: effect.id,
    name: known?.name ?? effect.id,
    description: known?.description ?? "",
    kind: known?.kind ?? "buff",
    turns: effect.turns,
  };
}

function fighterView(
  fighter: BattleFighter,
  view: BattleView,
  mine: boolean,
): FighterViewModel {
  const turn = view.turn;
  return {
    uid: fighter.uid,
    name: fighter.name,
    cardId: fighter.cardId,
    role: fighter.role,
    roleName: ROLES[fighter.role]?.name ?? fighter.role,
    hp: fighter.hp,
    maxHp: fighter.maxHp,
    hpPct: hpPercent(fighter.hp, fighter.maxHp),
    shield: fighter.shield,
    alive: fighter.alive,
    cooldown: fighter.cooldown,
    effects: fighter.effects.map(effectView),
    isActing: turn?.actorUid === fighter.uid,
    basicTarget: turn?.targets.includes(fighter.uid) ?? false,
    specialTarget: turn?.specialTargets.includes(fighter.uid) ?? false,
    mine,
  };
}

/**
 * Доступность действий. «Выключено» всегда с причиной, чтобы игрок понимал,
 * почему кнопка не работает, и не искал баг в интерфейсе.
 */
export function actionAvailability(view: BattleView): {
  basic: ActionAvailability;
  special: ActionAvailability;
} {
  if (view.status !== "active") {
    return {
      basic: { enabled: false, reason: STATUS_LABEL[view.status] },
      special: { enabled: false, reason: STATUS_LABEL[view.status] },
    };
  }
  if (!isMyTurn(view) || !view.turn) {
    return {
      basic: { enabled: false, reason: "Ход соперника" },
      special: { enabled: false, reason: "Ход соперника" },
    };
  }
  const actor = [...view.teams.a, ...view.teams.b].find((fighter) => fighter.uid === view.turn?.actorUid);
  const cooldownReason = actor && actor.cooldown > 0 ? `Перезарядка: ${actor.cooldown}` : null;
  return {
    basic: {
      enabled: view.turn.targets.length > 0,
      reason: view.turn.targets.length > 0 ? null : "Нет доступных целей",
    },
    special: {
      enabled: view.turn.canSpecial,
      reason: view.turn.canSpecial ? null : (cooldownReason ?? "Способность недоступна"),
    },
  };
}

export function arenaModel(view: BattleView): BattleArenaModel {
  const { mine, foe } = teamSides(view);
  return {
    mode: view.mode,
    modeLabel: MODE_LABEL[view.mode],
    status: view.status,
    statusLabel: STATUS_LABEL[view.status],
    round: view.round,
    turnNo: view.turnNo,
    mine: mine.map((fighter) => fighterView(fighter, view, true)),
    foe: foe.map((fighter) => fighterView(fighter, view, false)),
    actingUid: view.turn?.actorUid ?? null,
    myTurn: isMyTurn(view),
    actions: actionAvailability(view),
    targets: {
      basic: view.turn?.targets ?? [],
      special: view.turn?.specialTargets ?? [],
    },
    log: view.log,
  };
}

export type BattleResultTone = "win" | "loss" | "draw" | "neutral";

export type BattleResultModel = {
  tone: BattleResultTone;
  title: string;
  subtitle: string;
  reward: { amount: number; totalXp: number } | null;
  /** Пояснение, если награды нет вообще или она урезана дневным лимитом. */
  note: string | null;
  details: string[];
};

function resultTone(view: BattleView): BattleResultTone {
  if (view.status === "abandoned" || view.status === "expired" || view.status === "waiting") return "neutral";
  if (!view.outcome) return "neutral";
  if (view.outcome === "draw") return "draw";
  const winnerSide = view.outcome === "win_a" ? 0 : 1;
  return winnerSide === view.you.side ? "win" : "loss";
}

const TITLES: Record<BattleResultTone, string> = {
  win: "ПОБЕДА",
  loss: "ПОРАЖЕНИЕ",
  draw: "НИЧЬЯ",
  neutral: "БОЙ ЗАВЕРШЁН",
};

export function resultModel(view: BattleView, dailyCap?: number): BattleResultModel {
  const tone = resultTone(view);
  const details: string[] = [];
  if (view.summary) {
    details.push(`Раундов: ${view.summary.rounds}`);
    details.push(`Ходов: ${view.summary.actions}`);
    details.push(`Выбыло бойцов: ${view.summary.deaths}`);
    details.push(`HP к концу: ${Math.round(view.summary.hpLeftPct[0])}% / ${Math.round(view.summary.hpLeftPct[1])}%`);
  }

  let note: string | null = null;
  if (view.status === "abandoned") note = "Бой отменён — опыт не начисляется.";
  if (view.status === "expired") note = "Время боя истекло — опыт не начисляется.";
  if (view.status === "finished" && !view.reward) {
    note = dailyCap
      ? `Дневной лимит ${dailyCap} XP уже исчерпан — за этот бой опыт не начислен.`
      : "За этот бой опыт не начислен.";
  }

  const subtitle =
    view.status === "abandoned"
      ? "Партия закрыта без награды"
      : view.status === "expired"
        ? "Партия истекла по времени"
        : view.mode === "pve"
          ? "Против серверного ИИ"
          : "PvP-бой";

  return {
    tone,
    title: TITLES[tone],
    subtitle,
    reward: view.reward ? { amount: view.reward.amount, totalXp: view.reward.xp } : null,
    note,
    details,
  };
}

/** Баннер текущей партии в хабе: что происходит и куда идти. */
export type BattleBanner = {
  tone: "info" | "success" | "warning";
  title: string;
  text: string;
  action: "open" | "wait" | "result" | null;
};

export function currentBattleBanner(view: BattleView, now = Date.now()): BattleBanner | null {
  if (view.status === "waiting") {
    const remaining = remainingLabel(view.expiresAt, now);
    return {
      tone: "info",
      title: "Ждём соперника",
      text: remaining ? `Твой вызов активен. Осталось ${remaining}.` : "Твой вызов активен.",
      action: "wait",
    };
  }
  if (view.status === "active") {
    return {
      tone: isMyTurn(view) ? "success" : "info",
      title: isMyTurn(view) ? "Твой ход" : "Идёт бой",
      text: isMyTurn(view) ? "Бой ждёт твоего решения." : "Соперник обдумывает ход.",
      action: "open",
    };
  }
  if (view.status === "finished") {
    return {
      tone: "success",
      title: "Последний бой завершён",
      text: "Посмотри итог и награду.",
      action: "result",
    };
  }
  return null;
}

/** Остаток времени до `expiresAt` в формате «4:07»; null — если уже истекло. */
export function remainingLabel(expiresAt: string, now = Date.now()): string | null {
  const target = Date.parse(expiresAt);
  if (Number.isNaN(target)) return null;
  const seconds = Math.max(0, Math.ceil((target - now) / 1000));
  if (seconds === 0) return null;
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return `${minutes}:${String(rest).padStart(2, "0")}`;
}

export type HistoryRow = {
  id: string;
  title: string;
  tone: BattleResultTone;
  modeLabel: string;
  opponent: string;
  dateLabel: string;
  statusLabel: string;
};

function formatDate(iso: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const day = String(date.getUTCDate()).padStart(2, "0");
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const hours = String(date.getUTCHours()).padStart(2, "0");
  const minutes = String(date.getUTCMinutes()).padStart(2, "0");
  return `${day}.${month} ${hours}:${minutes} UTC`;
}

export function historyRow(entry: BattleHistoryEntry): HistoryRow {
  const tone: BattleResultTone =
    entry.status !== "finished" || !entry.outcome
      ? "neutral"
      : entry.outcome === "draw"
        ? "draw"
        : (entry.outcome === "win_a" ? 0 : 1) === entry.side
          ? "win"
          : "loss";
  return {
    id: entry.id,
    title: TITLES[tone],
    tone,
    modeLabel: entry.mode === "pve" ? "PvE" : "PvP",
    opponent: entry.mode === "pve" ? "ИИ" : (entry.opponent ?? "Соперник"),
    dateLabel: formatDate(entry.finishedAt ?? entry.createdAt),
    statusLabel: STATUS_LABEL[entry.status],
  };
}

export function historyRows(entries: BattleHistoryEntry[]): HistoryRow[] {
  return entries.map(historyRow);
}

/** Имена бойцов по uid: нужны журналу, чтобы не показывать uid игроку. */
export function fighterNames(view: BattleView): Record<string, string> {
  const names: Record<string, string> = {};
  for (const fighter of [...view.teams.a, ...view.teams.b]) names[fighter.uid] = fighter.name;
  return names;
}

/**
 * Строка журнала боя. Формулировка строится только по данным события:
 * никаких собственных расчётов урона — числа берутся из `damage` сервера.
 */
export function logText(entry: BattleLogEntry, names: Record<string, string>): string {
  const nameOf = (uid: string) => names[uid] ?? uid;
  const parts: string[] = [];
  const action = entry.action === "special" ? "способность" : "базовая атака";
  const target = entry.targetUid ? ` → ${nameOf(entry.targetUid)}` : "";
  parts.push(`${entry.actorName}: ${action}${target}`);

  for (const change of entry.damage) {
    if (change.hpTo < change.hpFrom) {
      parts.push(`${nameOf(change.uid)}: −${change.hpFrom - change.hpTo} HP`);
    } else if (change.hpTo > change.hpFrom) {
      parts.push(`${nameOf(change.uid)}: +${change.hpTo - change.hpFrom} HP`);
    }
    if (change.shieldTo > change.shieldFrom) {
      parts.push(`${nameOf(change.uid)}: щит +${change.shieldTo - change.shieldFrom}`);
    } else if (change.shieldTo < change.shieldFrom) {
      parts.push(`${nameOf(change.uid)}: щит −${change.shieldFrom - change.shieldTo}`);
    }
  }

  for (const effect of entry.effects) {
    const known = EFFECTS[effect.id];
    const label = known?.name ?? effect.id;
    parts.push(`${nameOf(effect.uid)}: ${effect.added ? "+" : "−"}${label}`);
  }

  for (const uid of entry.deaths) parts.push(`${nameOf(uid)} выбывает`);

  return parts.join(" · ");
}
