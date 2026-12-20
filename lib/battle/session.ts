/**
 * Серверное состояние боя: восстановление, проверка намерений и публичный вид.
 *
 * Боевой движок детерминирован: одинаковые seed, составы и последовательность
 * решений дают одно и то же состояние. Поэтому в базе не хранится «живой» объект
 * боя — только seed и журнал решений (battle_actions). Каждый запрос
 * восстанавливает бой заново, а значит перезагрузка приложения, рестарт сервера
 * или смена инстанса ничего не ломают.
 *
 * Здесь нет обращений к базе и нет секретов: модуль чистый и проверяется
 * unit-тестами. Seed наружу не отдаётся никогда — в публичном виде только
 * производные данные (HP, эффекты, очередь хода).
 */
import {
  canUseSpecial,
  createSession,
  legalTargets,
  makeFighter,
  sessionApply,
  sessionAuto,
  sessionNextActor,
  sessionOutcome,
  type BattleSession,
  type CardSpec,
  type Decision,
  type Fighter,
} from "./engine";
import type { EffectId, Role } from "./config";

/** Seed хранится в базе как 32 случайных байта в hex и клиенту не выдаётся. */
export const BATTLE_SEED_PATTERN = /^[0-9a-f]{64}$/;

export const BATTLE_ACTION_KINDS = ["basic", "special"] as const;
export type BattleActionKind = (typeof BATTLE_ACTION_KINDS)[number];

/** uid бойца задаёт движок: `<сторона>-<слот>` (0-0 … 1-2). */
export const BATTLE_TARGET_PATTERN = /^[01]-[0-2]$/;

/** Намерение клиента: только «что делать», без расчётов и целей по индексам. */
export type BattleIntent = { action: BattleActionKind; target?: string };

/** Запись журнала решений боя (battle_actions). */
export type StoredBattleAction = { turnNo: number; side: 0 | 1; intent: BattleIntent };

export type BattleOutcomeKind = "win_a" | "win_b" | "draw";

/** Итог боя: компактная сводка для battle_sessions.result и ответов API. */
export type BattleSummary = {
  winner: BattleOutcomeKind;
  rounds: number;
  actions: number;
  endedBy: "wipe" | "cap";
  deaths: number;
  hpLeftPct: [number, number];
};

export type BattleSetup = {
  seed: string;
  teamA: CardSpec[];
  teamB: CardSpec[];
  actions: readonly StoredBattleAction[];
};

/** Журнал не сходится с движком: это ошибка данных, а не действие игрока. */
export class BattleIntegrityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BattleIntegrityError";
  }
}

export function isBattleIntent(value: unknown): value is BattleIntent {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  if (!BATTLE_ACTION_KINDS.includes(record.action as BattleActionKind)) return false;
  if (record.target === undefined) return true;
  return typeof record.target === "string" && BATTLE_TARGET_PATTERN.test(record.target);
}

/** Намерение для журнала: цель записывается по uid, а не по позиции в массиве. */
export function intentFromDecision(decision: Decision): BattleIntent {
  return decision.special
    ? decision.target
      ? { action: "special", target: decision.target.uid }
      : { action: "special" }
    : decision.target
      ? { action: "basic", target: decision.target.uid }
      : { action: "basic" };
}

export type ReplayedBattle = {
  session: BattleSession;
  /** Сколько решений из журнала реально применено. */
  applied: number;
  /** Кто действует сейчас; null — бой завершён. */
  current: Fighter | null;
  finished: boolean;
  outcome: BattleOutcomeKind | null;
  /** Журнал ходов: производные события, восстановленные из уже применённых решений. */
  log: BattleLogEntry[];
};

/**
 * Запись журнала боя.
 *
 * Это производные данные, а не новые правила: запись собирается сравнением
 * состояния бойцов до и после хода, который движок и так выполняет. Никаких
 * бросков, формул и решений здесь нет, seed наружу не попадает.
 */
export type BattleLogEntry = {
  /** Номер хода (совпадает с battle_actions.turn_no). */
  turnNo: number;
  /** Раунд, в котором произошёл ход. */
  round: number;
  /** Сторона, чей боец действовал. */
  side: 0 | 1;
  actorUid: string;
  actorName: string;
  /** Что сделал боец: базовая атака или способность. */
  action: BattleActionKind;
  /** Выбранная цель; null — цель выбрал движок под правило. */
  targetUid: string | null;
  /** Изменения HP и щитов: только по тем бойцам, у кого они изменились. */
  damage: BattleLogHpChange[];
  /** Появившиеся и исчезнувшие эффекты. */
  effects: BattleLogEffectChange[];
  /** Бойцы, выбывшие этим ходом. */
  deaths: string[];
};

export type BattleLogHpChange = {
  uid: string;
  hpFrom: number;
  hpTo: number;
  shieldFrom: number;
  shieldTo: number;
};

export type BattleLogEffectChange = { uid: string; id: EffectId; added: boolean };

type FighterState = {
  uid: string;
  hp: number;
  shield: number;
  alive: boolean;
  effects: { id: EffectId; turns: number }[];
};

function fighterStates(session: BattleSession): FighterState[] {
  return [...session.battle.teams[0], ...session.battle.teams[1]].map((fighter) => ({
    uid: fighter.uid,
    hp: fighter.hp,
    shield: fighter.shield,
    alive: fighter.alive,
    effects: fighter.effects.map((effect) => ({ id: effect.id, turns: effect.turns })),
  }));
}

/** Собирает запись журнала из двух состояний боя. Только отображение, без расчётов. */
function logEntry(
  turnNo: number,
  round: number,
  actor: Fighter,
  intent: BattleIntent,
  before: FighterState[],
  after: FighterState[],
): BattleLogEntry {
  const damage: BattleLogHpChange[] = [];
  const effects: BattleLogEffectChange[] = [];
  const deaths: string[] = [];

  for (const previous of before) {
    const current = after.find((state) => state.uid === previous.uid);
    if (!current) continue;
    if (current.hp !== previous.hp || current.shield !== previous.shield) {
      damage.push({
        uid: current.uid,
        hpFrom: previous.hp,
        hpTo: current.hp,
        shieldFrom: previous.shield,
        shieldTo: current.shield,
      });
    }
    if (previous.alive && !current.alive) deaths.push(current.uid);
    for (const effect of current.effects) {
      if (!previous.effects.some((known) => known.id === effect.id)) {
        effects.push({ uid: current.uid, id: effect.id, added: true });
      }
    }
    for (const effect of previous.effects) {
      if (!current.effects.some((known) => known.id === effect.id)) {
        effects.push({ uid: current.uid, id: effect.id, added: false });
      }
    }
  }

  const fallbackTarget = damage.find((change) => change.uid[0] !== String(actor.side))?.uid ?? null;

  return {
    turnNo,
    round,
    side: actor.side,
    actorUid: actor.uid,
    actorName: actor.name,
    action: intent.action,
    targetUid: intent.target ?? fallbackTarget,
    damage,
    effects,
    deaths,
  };
}

export function outcomeKind(winner: 0 | 1 | "draw"): BattleOutcomeKind {
  return winner === 0 ? "win_a" : winner === 1 ? "win_b" : "draw";
}

function fighterByUid(session: BattleSession, uid: string): Fighter | undefined {
  return [...session.battle.teams[0], ...session.battle.teams[1]].find((fighter) => fighter.uid === uid);
}

function decisionFor(session: BattleSession, intent: BattleIntent): Decision {
  const actor = session.actor;
  if (!actor) throw new BattleIntegrityError("нет активного бойца");
  const special = intent.action === "special";
  return {
    ability: special ? actor.special : actor.basic,
    special,
    target: intent.target ? fighterByUid(session, intent.target) : undefined,
  };
}

/**
 * Восстанавливает бой из seed, составов и журнала решений.
 *
 * Проверяется целостность журнала (непрерывная нумерация ходов и сторона,
 * которой принадлежал ход): расхождение — ошибка данных, а не ход игрока.
 */
export function replayBattle(setup: BattleSetup): ReplayedBattle {
  if (!BATTLE_SEED_PATTERN.test(setup.seed)) throw new BattleIntegrityError("некорректный seed боя");

  const session = createSession(setup.teamA, setup.teamB, setup.seed);
  const log: BattleLogEntry[] = [];
  let applied = 0;

  for (const stored of setup.actions) {
    if (stored.turnNo !== applied + 1) {
      throw new BattleIntegrityError(
        `нарушен порядок ходов: ожидался ${applied + 1}, в журнале ${stored.turnNo}`,
      );
    }
    const actor = sessionNextActor(session);
    if (!actor) throw new BattleIntegrityError(`ход ${stored.turnNo} записан после завершения боя`);
    if (actor.side !== stored.side) {
      throw new BattleIntegrityError(
        `ход ${stored.turnNo} принадлежит стороне ${stored.side}, движок ждал сторону ${actor.side}`,
      );
    }
    const round = session.battle.round;
    const before = fighterStates(session);
    sessionApply(session, decisionFor(session, stored.intent));
    applied += 1;
    log.push(logEntry(applied, round, actor, stored.intent, before, fighterStates(session)));
  }

  const current = sessionNextActor(session);
  const finished = current === null;
  return {
    session,
    applied,
    current,
    finished,
    outcome: finished ? outcomeKind(sessionOutcome(session).winner) : null,
    log,
  };
}

/** Почему намерение сейчас недопустимо; null — ход корректен. */
export function intentProblem(replay: ReplayedBattle, intent: BattleIntent): string | null {
  const actor = replay.current;
  if (replay.finished || !actor) return "бой уже завершён";
  if (intent.action === "special" && !canUseSpecial(replay.session.battle, actor)) {
    return "способность недоступна";
  }
  if (intent.target) {
    const legal = legalTargets(replay.session.battle, actor, intent.action === "special");
    if (!legal.some((fighter) => fighter.uid === intent.target)) return "недопустимая цель";
  }
  return null;
}

/** Применяет проверенное намерение к уже восстановленному бою. */
export function applyIntent(replay: ReplayedBattle, intent: BattleIntent): void {
  sessionApply(replay.session, decisionFor(replay.session, intent));
  replay.current = null;
}

/** Ход компьютера (PvE): решение принимает движок, игрок его не выбирает. */
export function computerDecision(session: BattleSession): Decision {
  return sessionAuto(session);
}

/** Итоговая сводка боя для battle_sessions.result и ответа API. */
export function battleSummary(session: BattleSession): BattleSummary {
  const outcome = sessionOutcome(session);
  return {
    winner: outcomeKind(outcome.winner),
    rounds: outcome.rounds,
    actions: outcome.actions,
    endedBy: outcome.endedBy,
    deaths: outcome.deaths,
    hpLeftPct: outcome.hpLeftPct,
  };
}

export type BattleFighterView = {
  uid: string;
  side: 0 | 1;
  cardId: string;
  characterId: string;
  name: string;
  role: Role;
  hp: number;
  maxHp: number;
  shield: number;
  alive: boolean;
  cooldown: number;
  effects: { id: EffectId; turns: number }[];
};

export type BattleTurnView = {
  actorUid: string;
  side: 0 | 1;
  round: number;
  canSpecial: boolean;
  /** Допустимые цели базовой атаки (с учётом «Насмешки»). */
  targets: string[];
  /** Допустимые цели способности: способность игнорирует «Насмешку». */
  specialTargets: string[];
};

export type BattleSnapshotView = {
  round: number;
  actions: number;
  teams: [BattleFighterView[], BattleFighterView[]];
  turn: BattleTurnView | null;
  outcome: BattleOutcomeKind | null;
  summary: BattleSummary | null;
};

function fighterView(fighter: Fighter): BattleFighterView {
  return {
    uid: fighter.uid,
    side: fighter.side,
    cardId: fighter.cardId,
    characterId: fighter.characterId,
    name: fighter.name,
    role: fighter.role,
    hp: fighter.hp,
    maxHp: fighter.maxHp,
    shield: fighter.shield,
    alive: fighter.alive,
    cooldown: fighter.cooldown,
    effects: fighter.effects.map((effect) => ({ id: effect.id, turns: effect.turns })),
  };
}

/**
 * Публичное состояние боя: без seed, генератора случайных чисел и внутренних
 * счётчиков. Клиент видит только то, что нужно для интерфейса и решения.
 */
export function battleSnapshot(replay: ReplayedBattle): BattleSnapshotView {
  const actor = replay.current;
  const turn: BattleTurnView | null = actor
    ? {
        actorUid: actor.uid,
        side: actor.side,
        round: replay.session.battle.round,
        canSpecial: canUseSpecial(replay.session.battle, actor),
        targets: legalTargets(replay.session.battle, actor, false).map((fighter) => fighter.uid),
        specialTargets: legalTargets(replay.session.battle, actor, true).map((fighter) => fighter.uid),
      }
    : null;

  return {
    round: replay.session.battle.round,
    // Число применённых решений, а не выбранных движком бойцов: в публичном
    // виде оно должно совпадать с turnNo, иначе клиент видит лишний ход.
    actions: replay.applied,
    teams: [
      replay.session.battle.teams[0].map(fighterView),
      replay.session.battle.teams[1].map(fighterView),
    ],
    turn,
    outcome: replay.finished ? replay.outcome : null,
    summary: replay.finished ? battleSummary(replay.session) : null,
  };
}

/**
 * Превью состава до начала боя: нужно PvP-партии, которая ещё ждёт соперника,
 * — движок в этот момент ещё не построен, но карты игрока показать можно.
 * Бойцы создаются тем же `makeFighter`, поэтому статы совпадают с боевыми.
 */
export function previewTeam(team: CardSpec[], side: 0 | 1 = 0): BattleFighterView[] {
  return team.map((spec, index) => fighterView(makeFighter(spec, side, `${side}-${index}`, "balanced")));
}

export { fighterView };
