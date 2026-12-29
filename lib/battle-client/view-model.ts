/**
 * Производные данные для интерфейса боя v1.1.
 *
 * Здесь нет игровых расчётов: урон, ОД, КД и очередь приходят с сервера.
 * Модуль только раскладывает `BattleView` на подписи и флаги кнопок, чтобы
 * компоненты не повторяли одну и ту же разметку.
 */
import { CARD_V11_BY_ID } from "@/lib/battle/v11/cards";
import { abilityTargetKind } from "@/lib/battle/v11/engine";
import type {
  BattleFighter,
  BattleHistoryEntry,
  BattleLogEntry,
  BattleView,
  EffectId,
  FighterEffect,
} from "./types";

export const EFFECT_LABEL: Record<EffectId, { name: string; tone: "buff" | "debuff"; description: string }> = {
  burn: { name: "Горение", tone: "debuff", description: "2 урона в начале хода, игнорирует защиту и щит" },
  poison: { name: "Яд", tone: "debuff", description: "1 урон за стак (до 3) в начале хода" },
  regen: { name: "Регенерация", tone: "buff", description: "+3 HP в начале хода" },
  atkup: { name: "Усиление", tone: "buff", description: "+2 к ATK" },
  spdup: { name: "Ускорение", tone: "buff", description: "+2 к SPD" },
  weaken: { name: "Ослабление", tone: "debuff", description: "−2 к ATK" },
  slow: { name: "Замедление", tone: "debuff", description: "−2 к SPD" },
};

const ACTION_LABEL = {
  attack: "Атака",
  ability: "Способность",
  defend: "Защита",
  pass: "Пропуск",
} as const;

export function modeLabel(mode: BattleView["mode"] | null | undefined): string {
  if (mode === "pve") return "PvE · против ИИ";
  if (mode === "pvp") return "PvP · с игроком";
  return "Бой";
}

export function statusLabel(status: BattleView["status"] | BattleHistoryEntry["status"]): string {
  switch (status) {
    case "waiting":
      return "Ждём соперника";
    case "active":
      return "Бой идёт";
    case "finished":
      return "Бой завершён";
    case "abandoned":
      return "Бой отменён";
    case "expired":
      return "Время истекло";
    default:
      return "Бой";
  }
}

export function outcomeLabel(outcome: BattleView["outcome"]): string {
  if (outcome === "draw") return "Ничья";
  if (outcome === "win_a") return "Победа стороны A";
  if (outcome === "win_b") return "Победа стороны B";
  return "Без исхода";
}

/** Победа/поражение с точки зрения игрока. */
export function myOutcome(view: Pick<BattleView, "outcome" | "you">): "win" | "loss" | "draw" | null {
  if (!view.outcome) return null;
  if (view.outcome === "draw") return "draw";
  const winner = view.outcome === "win_a" ? 0 : 1;
  return winner === view.you.side ? "win" : "loss";
}

export function hpPct(fighter: Pick<BattleFighter, "hp" | "maxHp">): number {
  if (fighter.maxHp <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((fighter.hp / fighter.maxHp) * 100)));
}

export function effectText(effect: FighterEffect): string {
  const label = EFFECT_LABEL[effect.id]?.name ?? effect.id;
  const value = effect.id === "poison" ? `×${effect.value}` : "";
  return `${label}${value} · ${effect.turns}`;
}

export function effectTone(effect: FighterEffect): "buff" | "debuff" {
  return EFFECT_LABEL[effect.id]?.tone ?? "buff";
}

export function fighterNames(view: BattleView): Record<string, string> {
  const names: Record<string, string> = {};
  for (const fighter of [...view.teams.a, ...view.teams.b]) names[fighter.uid] = fighter.name;
  return names;
}

export type ActionAvailability = { enabled: boolean; reason: string | null };

type AbilityTargetSide = "enemy" | "ally" | "pair" | "self";

/**
 * Сторона цели конкретной способности по данным движка v1.1.
 *
 * `abilityTargetKind` возвращает `enemy`/`ally` для способностей с выбором
 * одной цели, `pair` для союзника и врага, `null` для массовых и self. Шаги
 * (`enemies`/`allies`) не требуют выбора, а способность, все шаги которой
 * направлены на `self`, должна показать только активного бойца.
 */
function abilityTargetSide(cardId: string | undefined): AbilityTargetSide | null {
  const card = cardId ? CARD_V11_BY_ID[cardId] : undefined;
  if (!card || card.ability.steps.length === 0) return null;

  const kind = abilityTargetKind(card.ability);
  if (kind) return kind;

  return card.ability.steps.every((step) => step.target === "self") ? "self" : null;
}

export type ArenaModel = {
  selectionKey: string;
  modeLabel: string;
  round: number;
  turnNo: number;
  actions: number;
  od: number;
  myTurn: boolean;
  activeUid: string | null;
  mine: BattleFighter[];
  foe: BattleFighter[];
  ability: {
    label: string;
    cost: number;
    cooldown: number;
    remaining: number;
    requiresTarget: boolean;
    pairEnemies: string[] | null;
    enabled: boolean;
    reason: string | null;
  };
  actionsEnabled: {
    attack: ActionAvailability;
    ability: ActionAvailability;
    defend: ActionAvailability;
    pass: ActionAvailability;
  };
  /** Допустимые цели для атаки и способности (uid). */
  targets: { attack: string[]; ability: string[] };
  log: BattleLogEntry[];
};

export function arenaModel(view: BattleView): ArenaModel {
  const mySide = view.you.side;
  const mine = [...view.teams.a, ...view.teams.b].filter((fighter) => fighter.side === mySide);
  const foe = [...view.teams.a, ...view.teams.b].filter((fighter) => fighter.side !== mySide);
  const turn = view.turn;
  const myTurn = Boolean(turn && turn.side === mySide && view.status === "active");
  const active = turn ? ([...view.teams.a, ...view.teams.b].find((fighter) => fighter.uid === turn.actorUid) ?? null) : null;
  const ability = turn
    ? turn.ability
    : {
        name: active?.ability.name ?? "",
        category: active?.ability.category ?? "",
        cost: active?.ability.cost ?? 0,
        cooldown: active?.ability.cooldown ?? 0,
        remaining: active?.ability.remaining ?? 0,
        ready: active?.ability.ready ?? false,
        usable: false,
        reason: null,
        requiresTarget: active?.ability.requiresTarget ?? false,
      };

  const notMyTurn = "Сейчас ходит другой боец";
  const attackTargets = turn ? turn.targets.enemy : [];
  const targetSide = active ? abilityTargetSide(active.cardId) : null;
  const requiresTarget = targetSide !== null;
  const pairEnemies = targetSide === "pair"
    ? (turn?.targets.enemy ?? []).filter(uid => foe.some(f => f.uid === uid && f.alive))
    : null;
  let abilityTargets: string[] = [];
  if (targetSide === "pair") {
    abilityTargets = (turn?.targets.ally ?? []).filter(uid => mine.some(f => f.uid === uid && f.alive));
  } else if (turn && targetSide) {
    abilityTargets = targetSide === "self" ? [turn.actorUid] : turn.targets[targetSide];
  }

  const missingPair = pairEnemies !== null && (!pairEnemies.length || !abilityTargets.length);
  const availability = {
    enabled: myTurn && ability.usable && !missingPair,
    reason: !myTurn ? notMyTurn : ability.reason ?? (missingPair ? "Нет пары целей" : null),
  };

  return {
    // При изменении хода или доступной пары React сбрасывает незавершённый выбор.
    selectionKey: JSON.stringify([view.id, view.turnNo, turn?.actorUid, myTurn,
      pairEnemies && [availability.enabled, abilityTargets, pairEnemies]]),
    modeLabel: modeLabel(view.mode),
    round: view.round,
    turnNo: view.turnNo,
    actions: view.actions,
    od: turn?.od ?? 0,
    myTurn,
    activeUid: turn?.actorUid ?? null,
    mine,
    foe,
    ability: {
      label: ability.name,
      cost: ability.cost,
      cooldown: ability.cooldown,
      remaining: ability.remaining,
      requiresTarget: requiresTarget,
      pairEnemies,
      ...availability,
    },
    actionsEnabled: {
      attack: {
        enabled: myTurn && (turn?.canAttack ?? false),
        reason: myTurn ? (turn?.canAttack ? null : "Нет цели или не хватает ОД") : notMyTurn,
      },
      ability: availability,
      defend: { enabled: myTurn, reason: myTurn ? null : notMyTurn },
      pass: { enabled: myTurn, reason: myTurn ? null : notMyTurn },
    },
    targets: { attack: attackTargets, ability: abilityTargets },
    log: view.log,
  };
}

export function actionLabel(kind: keyof typeof ACTION_LABEL): string {
  return ACTION_LABEL[kind];
}

export function logText(entry: BattleLogEntry, names: Record<string, string>, cardNames: Record<string, string> = {}): string {
  const actor = entry.actor ? (names[entry.actor] ?? entry.actor) : null;
  const target = entry.target ? (names[entry.target] ?? entry.target) : null;

  switch (entry.type) {
    case "round-start":
      return `Раунд ${entry.round}: очередь хода определена`;
    case "turn-start":
      return `${actor ?? "Боец"} начинает ход`;
    case "action":
      if (entry.note === "timeout") return `${actor}: время истекло, автоматический пропуск`;
      if (entry.note === "pass") return `${actor}: добровольный пропуск`;
      if (entry.note?.startsWith("attack:")) return `${actor} атакует: базовый удар`;
      if (entry.note?.startsWith("ability:")) {
        const cardId = entry.note.split(":")[1] ?? "";
        return `${actor} использует способность${cardNames[cardId] ? ` «${cardNames[cardId]}»` : ""}`;
      }
      return `${actor}: действие`;
    case "damage": {
      const effect = entry.effect ? ` (${EFFECT_LABEL[entry.effect]?.name ?? entry.effect})` : "";
      return `${target ?? "Цель"} теряет ${entry.amount ?? 0} HP${effect}`;
    }
    case "heal":
      return `${target ?? "Цель"} восстанавливает ${entry.amount ?? 0} HP`;
    case "shield":
      return entry.amount === 0
        ? `Щит ${target ?? "цели"} не заменён: новый слабее`
        : `${target ?? "Цель"} получает щит ${entry.amount ?? 0}`;
    case "effect":
      return `${target ?? "Цель"}: ${EFFECT_LABEL[entry.effect ?? "burn"]?.name ?? entry.effect}${entry.amount ? ` (${entry.amount})` : ""}`;
    case "death":
      return `${target ?? "Боец"} выбывает из боя`;
    case "turn-end":
      return "Ход завершён";
    case "battle-end":
      if (entry.note === "timeout") return "Техническое поражение после трёх таймаутов подряд";
      if (entry.note === "draw") return "Бой окончен: ничья";
      if (entry.note === "0") return "Бой окончен: победа стороны A";
      if (entry.note === "1") return "Бой окончен: победа стороны B";
      return "Бой окончен";
    default:
      return entry.note ?? "";
  }
}

export type ResultModel = {
  title: string;
  subtitle: string;
  tone: "win" | "loss" | "draw" | "neutral";
  reward: { amount: number; totalXp: number } | null;
  note: string | null;
  details: string[];
};

export function resultModel(view: BattleView): ResultModel {
  const outcome = myOutcome(view);
  const summary = view.summary;
  const details: string[] = [];
  if (summary) {
    details.push(`Раундов: ${summary.rounds}`, `Действий: ${summary.actions}`);
    details.push(`HP: ты ${summary.hpLeft[view.you.side]} · соперник ${summary.hpLeft[view.you.side === 0 ? 1 : 0]}`);
    if (summary.endedBy === "timeout") details.push(outcome === "win"
      ? "Соперник трижды подряд не завершил ход вовремя."
      : "Ты трижды подряд не завершил ход вовремя. Опыт не начислен.");
    if (summary.endedBy === "rounds") details.push("Итог по суммарному HP после 20 раундов");
  }

  if (view.status === "abandoned") {
    return {
      title: "Бой отменён",
      subtitle: statusLabel(view.status),
      tone: "neutral",
      reward: null,
      note: "Партия закрыта без результата и без опыта.",
      details,
    };
  }
  if (view.status === "expired") {
    return {
      title: "Время истекло",
      subtitle: statusLabel(view.status),
      tone: "neutral",
      reward: null,
      note: "Партия закрыта по сроку. Опыт не начислен.",
      details,
    };
  }
  if (outcome === "win") {
    return {
      title: summary?.endedBy === "timeout" ? "Техническая победа" : "Победа",
      subtitle: modeLabel(view.mode),
      tone: "win",
      reward: view.reward ? { amount: view.reward.amount, totalXp: view.reward.xp } : null,
      note: view.reward && view.reward.amount === 0 ? "Дневной лимит опыта уже израсходован." : null,
      details,
    };
  }
  if (outcome === "loss") {
    return {
      title: summary?.endedBy === "timeout" ? "Техническое поражение" : "Поражение",
      subtitle: modeLabel(view.mode),
      tone: "loss",
      reward: view.reward ? { amount: view.reward.amount, totalXp: view.reward.xp } : null,
      note: null,
      details,
    };
  }
  if (outcome === "draw") {
    return {
      title: "Ничья",
      subtitle: modeLabel(view.mode),
      tone: "draw",
      reward: view.reward ? { amount: view.reward.amount, totalXp: view.reward.xp } : null,
      note: "Обе стороны закончили с равным суммарным HP.",
      details,
    };
  }
  return {
    title: "Бой завершён",
    subtitle: modeLabel(view.mode),
    tone: "neutral",
    reward: null,
    note: null,
    details,
  };
}

export function remainingLabel(expiresAt: string, now: number): string {
  const left = new Date(expiresAt).getTime() - now;
  if (!Number.isFinite(left) || left <= 0) return "истекло";
  const totalSeconds = Math.floor(left / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

export type HistoryRow = {
  id: string;
  title: string;
  tone: "win" | "loss" | "draw" | "neutral";
  modeLabel: string;
  opponent: string;
  statusLabel: string;
  dateLabel: string;
};

export function historyRows(entries: BattleHistoryEntry[]): HistoryRow[] {
  return entries.map((entry) => {
    const won = entry.outcome === (entry.side === 0 ? "win_a" : "win_b");
    const lost = entry.outcome === (entry.side === 0 ? "win_b" : "win_a");
    const outcome = entry.status !== "finished" ? "neutral" : entry.outcome === "draw" ? "draw" : won ? "win" : lost ? "loss" : "neutral";
    return {
      id: entry.id,
      title: entry.summary?.endedBy === "timeout"
        ? (won ? "Техническая победа" : "Техническое поражение")
        : outcome === "win" ? "Победа" : outcome === "loss" ? "Поражение" : outcome === "draw" ? "Ничья" : "Не завершён",
      tone: outcome,
      modeLabel: modeLabel(entry.mode),
      opponent: entry.opponent ?? (entry.mode === "pve" ? "ИИ" : "соперник"),
      statusLabel: statusLabel(entry.status),
      dateLabel: new Date(entry.finishedAt ?? entry.createdAt).toLocaleDateString("ru-RU"),
    };
  });
}
