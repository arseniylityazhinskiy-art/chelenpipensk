import "server-only";
import { randomBytes, randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import catalog from "@/lib/catalog.json";
import { getPool } from "@/lib/db";
import type { CurrentPlayer } from "@/lib/auth/session";
import { assertApprovedBattleCatalog, battleTeamFromCardIds } from "./catalog";
import { RULES } from "./config";
import { sessionApply, sessionNextActor, type BattleSession, type CardSpec, type Fighter } from "./engine";
import { opponentTeam } from "./opponent";
import {
  applyIntent,
  battleSnapshot,
  battleSummary,
  computerDecision,
  intentFromDecision,
  intentProblem,
  isBattleIntent,
  outcomeKind,
  previewTeam,
  replayBattle,
  BattleIntegrityError,
  type BattleActionKind,
  type BattleFighterView,
  type BattleIntent,
  type BattleLogEntry,
  type BattleOutcomeKind,
  type BattleSummary,
  type BattleTurnView,
  type StoredBattleAction,
} from "./session";

/**
 * Серверная служба боёв: создание партии, ходы, восстановление состояния и
 * завершение. Все расчёты выполняются здесь; клиент присылает только намерение
 * («базовая атака» или «способность», при желании — uid цели).
 *
 * Защита от подделок и гонок держится на трёх уровнях:
 *   1) блокировка строки партии (`FOR UPDATE`) сериализует ходы одной партии;
 *   2) блокировка строки игрока (`FOR UPDATE`) не даёт завести второй бой;
 *   3) уникальные индексы схемы (`battle_actions(session_id, turn_no)`,
 *      `battle_actions(session_id, request_id)`, частичные индексы активных
 *      партий, `battle_rewards`) отсекают повторы на уровне данных.
 */

export const BATTLE_MODES = ["pve", "pvp"] as const;
export type BattleMode = (typeof BATTLE_MODES)[number];

export const BATTLE_STATUSES = ["waiting", "active", "finished", "abandoned", "expired"] as const;
export type BattleStatus = (typeof BATTLE_STATUSES)[number];

/** Срок жизни незавершённой партии. Продлевается каждым ходом. */
export const BATTLE_TTL_SECONDS = {
  /** PvE: партия с ИИ живёт два часа и продлевается каждым ходом. */
  pve: 2 * 60 * 60,
  /** PvP: ожидание соперника — десять минут, потом партия истекает. */
  pvpWaiting: 10 * 60,
  /** PvP: активная партия живёт два часа, каждый ход продлевает срок. */
  pvpActive: 2 * 60 * 60,
} as const;

/**
 * Единственная награда за бой — опыт. Наборы и карты не выдаются.
 *
 * Значения утверждены владельцем проекта: победа 30, ничья 25, поражение 20.
 * Порядок величин задан правилом «участие тоже ценно»: проигравший получает
 * меньше победителя, но не в разы, поэтому договорные PvP-обмены победами не
 * выгоднее честной игры. Потолок — 300 XP за сутки UTC.
 */
export const BATTLE_XP = {
  win: 30,
  draw: 25,
  loss: 20,
  /**
   * Потолок боевого опыта за сутки (UTC).
   *
   * Единственная защита от накрутки, и она покрывает сразу все схемы: и
   * договорные PvP-бои «ты мне — я тебе», и бота, который без остановки
   * обыгрывает ИИ. Без потолка оба сценария дают неограниченный опыт, с ним —
   * одинаковый предел на аккаунт.
   */
  dailyCap: 300,
} as const;

/** Предохранитель: столько ходов ИИ сервер сделает за один запрос максимум. */
const MAX_COMPUTER_ACTIONS = 64;

/** Сколько последних ходов боя отдаётся в журнале: ответ не должен расти. */
export const BATTLE_LOG_LIMIT = 40;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CARD_ID_PATTERN = /^C\d{3}$/;

export type BattleErrorCode =
  | "not-found"
  | "not-a-participant"
  | "in-progress"
  | "not-started"
  | "finished"
  | "expired"
  | "not-your-turn"
  | "stale-turn"
  | "invalid-move"
  | "invalid-team"
  | "invalid-mode"
  | "invalid-request"
  | "no-waiting-battle";

/** Ошибка игрового сценария, которую маршрут переводит в HTTP-ответ. */
export class BattleError extends Error {
  constructor(
    readonly code: BattleErrorCode,
    readonly details: Record<string, unknown> = {},
  ) {
    super(code);
    this.name = "BattleError";
  }
}

export type BattlePlayerView = { id: string; displayName: string };

export type BattleView = {
  id: string;
  mode: BattleMode;
  status: BattleStatus;
  catalogVersion: string;
  /** Число применённых решений: клиент присылает его обратно в ходе. */
  turnNo: number;
  you: { playerId: string; side: 0 | 1 };
  players: { a: BattlePlayerView; b: BattlePlayerView | null };
  round: number;
  actions: number;
  teams: { a: BattleFighterView[]; b: BattleFighterView[] };
  turn: BattleTurnView | null;
  outcome: BattleOutcomeKind | null;
  summary: BattleSummary | null;
  reward: { kind: "xp"; amount: number; xp: number } | null;
  /**
   * Журнал последних ходов: производные события из replay, без новых правил.
   * Хранится только последние BATTLE_LOG_LIMIT записей, чтобы ответ не рос.
   */
  log: BattleLogEntry[];
  createdAt: string;
  expiresAt: string;
  finishedAt: string | null;
};

export type BattlePayload = { battle: BattleView; replayed?: boolean };

export type CreateBattleInput = { mode: BattleMode; cards: string[]; sessionId?: string };
export type JoinBattleInput = { cards: string[]; sessionId?: string };
export type SubmitMoveInput = {
  turn: number;
  action: BattleActionKind;
  target?: string;
  requestId: string;
};

type SessionRow = {
  id: string;
  mode: BattleMode;
  status: BattleStatus;
  catalogVersion: string;
  playerA: string;
  playerB: string | null;
  teamA: unknown;
  teamB: unknown;
  seed: string;
  turnNo: number;
  outcome: BattleOutcomeKind | null;
  result: unknown;
  expiresAt: Date;
  createdAt: Date;
  finishedAt: Date | null;
};

type ActionRow = { turnNo: number; side: number; requestId: string; decision: unknown };
type RewardRow = { amount: number; xp: number };
type PlayerRow = { id: string; displayName: string };

const SESSION_COLUMNS = `id::text AS id,
         mode,
         status,
         catalog_version AS "catalogVersion",
         player_a::text AS "playerA",
         player_b::text AS "playerB",
         team_a AS "teamA",
         team_b AS "teamB",
         seed,
         turn_no AS "turnNo",
         outcome,
         result,
         expires_at AS "expiresAt",
         created_at AS "createdAt",
         finished_at AS "finishedAt"`;

type Queryable = Pick<Pool, "query">;

function teamSpecs(value: unknown): CardSpec[] {
  if (!Array.isArray(value)) throw new BattleIntegrityError("состав боя испорчен");
  const cardIds = value.map((entry) => {
    const cardId = typeof entry === "object" && entry !== null ? (entry as { cardId?: unknown }).cardId : undefined;
    if (typeof cardId !== "string") throw new BattleIntegrityError("состав боя испорчен");
    return cardId;
  });
  try {
    return battleTeamFromCardIds(cardIds);
  } catch (error) {
    throw new BattleIntegrityError(
      `состав боя не проходит правила: ${error instanceof Error ? error.message : "неизвестная ошибка"}`,
    );
  }
}

function teamJson(team: readonly CardSpec[]): string {
  return JSON.stringify(team.map((spec) => ({ cardId: spec.cardId })));
}

export function normalizeCards(value: unknown): string[] {
  if (!Array.isArray(value) || value.length !== RULES.teamSize) {
    throw new BattleError("invalid-team", { reason: `нужно ровно ${RULES.teamSize} карты` });
  }
  const cards = value.map((entry) => {
    if (typeof entry !== "string" || !CARD_ID_PATTERN.test(entry)) {
      throw new BattleError("invalid-team", { reason: "некорректный идентификатор карты" });
    }
    return entry;
  });
  if (new Set(cards).size !== cards.length) {
    throw new BattleError("invalid-team", { reason: "карты в составе повторяются" });
  }
  return cards;
}

export function normalizeMode(value: unknown): BattleMode {
  if (value === "pve" || value === "pvp") return value;
  throw new BattleError("invalid-mode");
}

function requireUuid(value: unknown, code: "invalid-request" | "not-found"): string {
  if (typeof value !== "string" || !UUID_PATTERN.test(value)) throw new BattleError(code);
  return value;
}

export function normalizeRequestId(value: unknown): string {
  return requireUuid(value, "invalid-request");
}

function sideOf(row: SessionRow, playerId: string): 0 | 1 | null {
  if (row.playerA === playerId) return 0;
  if (row.playerB === playerId) return 1;
  return null;
}

function xpForOutcome(outcome: BattleOutcomeKind, side: 0 | 1): number {
  if (outcome === "draw") return BATTLE_XP.draw;
  const winnerSide = outcome === "win_a" ? 0 : 1;
  return winnerSide === side ? BATTLE_XP.win : BATTLE_XP.loss;
}

async function lockPlayer(client: PoolClient, playerId: string): Promise<void> {
  const result = await client.query(`SELECT id FROM public.players WHERE id = $1 FOR UPDATE`, [playerId]);
  if (result.rowCount === 0) throw new BattleError("not-found");
}

async function expirePlayerBattles(queryable: Queryable, playerId: string): Promise<void> {
  await queryable.query(
    `UPDATE public.battle_sessions
        SET status = 'expired', finished_at = now(), updated_at = now()
      WHERE (player_a = $1 OR player_b = $1)
        AND status IN ('waiting', 'active')
        AND expires_at <= now()`,
    [playerId],
  );
}

/**
 * Уборка просроченных партий по всему кластеру. Вызывается обслуживанием
 * (например, cron-задачей), а не на каждом запросе игрока.
 */
export async function expireBattles(pool: Pool = getPool(), limit = 500): Promise<number> {
  const result = await pool.query(
    `UPDATE public.battle_sessions
        SET status = 'expired', finished_at = now(), updated_at = now()
      WHERE id IN (
        SELECT id FROM public.battle_sessions
         WHERE status IN ('waiting', 'active') AND expires_at <= now()
         ORDER BY expires_at
         LIMIT $1
      )`,
    [limit],
  );
  return result.rowCount ?? 0;
}

async function findUnfinished(client: PoolClient, playerId: string): Promise<string | null> {
  const result = await client.query<{ id: string }>(
    `SELECT id::text AS id
       FROM public.battle_sessions
      WHERE (player_a = $1 OR player_b = $1)
        AND status IN ('waiting', 'active')
      ORDER BY created_at DESC
      LIMIT 1`,
    [playerId],
  );
  return result.rows[0]?.id ?? null;
}

/** Карты боя обязаны быть в колоде игрока и принадлежать ему. */
async function resolveTeam(client: PoolClient, playerId: string, cardIds: string[]): Promise<CardSpec[]> {
  let specs: CardSpec[];
  try {
    specs = battleTeamFromCardIds(cardIds);
  } catch (error) {
    throw new BattleError("invalid-team", {
      reason: error instanceof Error ? error.message : "состав не проходит правила",
    });
  }

  const result = await client.query<{ cardId: string }>(
    `SELECT dc.card_id AS "cardId"
       FROM public.player_deck_cards AS dc
       JOIN public.player_decks AS d ON d.id = dc.deck_id
       JOIN public.player_collection AS pc
         ON pc.player_id = d.player_id
        AND pc.catalog_version = d.catalog_version
        AND pc.card_id = dc.card_id
      WHERE d.player_id = $1
        AND d.catalog_version = $2
        AND pc.quantity > 0
        AND dc.card_id = ANY($3::text[])`,
    [playerId, catalog.version, cardIds],
  );

  if ((result.rowCount ?? 0) !== cardIds.length) {
    throw new BattleError("invalid-team", { reason: "карты должны быть в колоде игрока" });
  }

  return specs;
}

async function loadSessionRow(queryable: Queryable, sessionId: string): Promise<SessionRow | null> {
  const result = await queryable.query<SessionRow>(
    `SELECT ${SESSION_COLUMNS} FROM public.battle_sessions WHERE id = $1`,
    [sessionId],
  );
  return result.rows[0] ?? null;
}

async function lockSessionRow(client: PoolClient, sessionId: string): Promise<SessionRow | null> {
  const result = await client.query<SessionRow>(
    `SELECT ${SESSION_COLUMNS} FROM public.battle_sessions WHERE id = $1 FOR UPDATE`,
    [sessionId],
  );
  return result.rows[0] ?? null;
}

async function loadActions(queryable: Queryable, sessionId: string): Promise<ActionRow[]> {
  const result = await queryable.query<ActionRow>(
    `SELECT turn_no AS "turnNo", side, request_id AS "requestId", decision
       FROM public.battle_actions
      WHERE session_id = $1
      ORDER BY turn_no`,
    [sessionId],
  );
  return result.rows.map((row) => ({ ...row, turnNo: Number(row.turnNo), side: Number(row.side) }));
}

function storedActions(rows: readonly ActionRow[]): StoredBattleAction[] {
  return rows.map((row) => {
    if (!isBattleIntent(row.decision)) throw new BattleIntegrityError(`решение хода ${row.turnNo} испорчено`);
    if (row.side !== 0 && row.side !== 1) throw new BattleIntegrityError(`сторона хода ${row.turnNo} испорчена`);
    return { turnNo: row.turnNo, side: row.side, intent: row.decision };
  });
}

async function insertAction(
  client: PoolClient,
  sessionId: string,
  turnNo: number,
  side: 0 | 1,
  requestId: string,
  intent: BattleIntent,
): Promise<void> {
  await client.query(
    `INSERT INTO public.battle_actions (session_id, turn_no, side, request_id, decision)
     VALUES ($1, $2, $3, $4, $5::jsonb)`,
    [sessionId, turnNo, side, requestId, JSON.stringify(intent)],
  );
}

/**
 * Доигрывает ходы компьютера, пока очередь не вернётся к игроку.
 *
 * Нужен и при создании PvE-боя (в раунде первым может ходить ИИ), и после
 * хода игрока. `actor` — уже выбранный движком боец, поэтому лишнего шага
 * очереди здесь нет. Каждое решение ИИ попадает в журнал: без этого бой
 * нельзя было бы восстановить один в один.
 */
async function playComputerFrom(
  client: PoolClient,
  sessionId: string,
  session: BattleSession,
  actor: Fighter | null,
  turnNo: number,
): Promise<{ turnNo: number; actor: Fighter | null }> {
  let current = actor;
  let turns = turnNo;

  for (let guard = 0; current && current.side === 1 && guard < MAX_COMPUTER_ACTIONS; guard++) {
    const decision = computerDecision(session);
    turns += 1;
    await insertAction(client, sessionId, turns, 1, randomUUID(), intentFromDecision(decision));
    sessionApply(session, decision);
    current = sessionNextActor(session);
  }

  return { turnNo: turns, actor: current };
}

/**
 * Сколько боевого опыта игрок уже получил за текущие сутки UTC.
 *
 * Границы суток считаются по UTC, а не по `TimeZone` сессии PostgreSQL:
 * `now() AT TIME ZONE 'UTC'` даёт настенное время UTC, `date_trunc('day', …)`
 * отрезает от него полночь, а обратное `AT TIME ZONE 'UTC'` превращает её в
 * `timestamptz`. Без этих преобразований `date_trunc('day', now())` зависел бы
 * от настройки сервера и лимит сбрасывался бы не в 00:00 UTC.
 */
async function battleXpToday(client: Queryable, playerId: string): Promise<number> {
  const result = await client.query<{ earned: number }>(
    `SELECT COALESCE(sum(amount), 0)::int AS earned
       FROM public.battle_rewards
      WHERE player_id = $1
        AND reward_kind = 'xp'
        AND created_at >= date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'`,
    [playerId],
  );
  return Number(result.rows[0]?.earned ?? 0);
}

async function awardXp(client: PoolClient, row: SessionRow, outcome: BattleOutcomeKind): Promise<void> {
  const participants: { playerId: string; side: 0 | 1 }[] =
    row.mode === "pve"
      ? [{ playerId: row.playerA, side: 0 }]
      : row.playerB
        ? [
            { playerId: row.playerA, side: 0 },
            { playerId: row.playerB, side: 1 },
          ]
        : [];

  for (const participant of participants) {
    const base = xpForOutcome(outcome, participant.side);
    // Дневной потолок режет награду, но не отменяет сам бой: если лимит
    // исчерпан, записи о награде просто нет — повторно её не получить.
    const amount = Math.min(base, BATTLE_XP.dailyCap - (await battleXpToday(client, participant.playerId)));
    if (amount <= 0) continue;

    const inserted = await client.query(
      `INSERT INTO public.battle_rewards (session_id, player_id, request_id, reward_kind, amount)
       VALUES ($1, $2, $3, 'xp', $4)
       ON CONFLICT (session_id, player_id, reward_kind) DO NOTHING
       RETURNING id`,
      [row.id, participant.playerId, randomUUID(), amount],
    );
    if ((inserted.rowCount ?? 0) > 0) {
      await client.query(`UPDATE public.players SET xp = xp + $2, updated_at = now() WHERE id = $1`, [
        participant.playerId,
        amount,
      ]);
    }
  }
}

async function finishSession(
  client: PoolClient,
  row: SessionRow,
  turnNo: number,
  outcome: BattleOutcomeKind,
  summary: BattleSummary,
): Promise<void> {
  await client.query(
    `UPDATE public.battle_sessions
        SET status = 'finished',
            outcome = $2,
            result = $3::jsonb,
            turn_no = $4,
            finished_at = now(),
            updated_at = now()
      WHERE id = $1`,
    [row.id, outcome, JSON.stringify(summary), turnNo],
  );
  await awardXp(client, { ...row, outcome }, outcome);
}

async function loadParticipants(queryable: Queryable, row: SessionRow): Promise<{ a: BattlePlayerView; b: BattlePlayerView | null }> {
  const ids = [row.playerA, row.playerB].filter((id): id is string => typeof id === "string");
  const result = await queryable.query<PlayerRow>(
    `SELECT id::text AS id, display_name AS "displayName" FROM public.players WHERE id = ANY($1::uuid[])`,
    [ids],
  );
  const byId = new Map(result.rows.map((player) => [player.id, player]));
  const a = byId.get(row.playerA);
  if (!a) throw new BattleIntegrityError("игрок партии не найден");
  return { a, b: row.playerB ? (byId.get(row.playerB) ?? null) : null };
}

async function loadReward(queryable: Queryable, sessionId: string, playerId: string): Promise<BattleView["reward"]> {
  const result = await queryable.query<RewardRow>(
    `SELECT r.amount, p.xp
       FROM public.battle_rewards AS r
       JOIN public.players AS p ON p.id = r.player_id
      WHERE r.session_id = $1 AND r.player_id = $2 AND r.reward_kind = 'xp'`,
    [sessionId, playerId],
  );
  const reward = result.rows[0];
  return reward ? { kind: "xp", amount: Number(reward.amount), xp: Number(reward.xp) } : null;
}

function composeView(
  row: SessionRow,
  options: {
    playerId: string;
    side: 0 | 1;
    snapshot: {
      round: number;
      actions: number;
      teams: { a: BattleFighterView[]; b: BattleFighterView[] };
      turn: BattleTurnView | null;
      outcome: BattleOutcomeKind | null;
      summary: BattleSummary | null;
    };
    players: { a: BattlePlayerView; b: BattlePlayerView | null };
    reward: BattleView["reward"];
    log?: BattleLogEntry[];
  },
): BattleView {
  const active = row.status === "active";
  return {
    id: row.id,
    mode: row.mode,
    status: row.status,
    catalogVersion: row.catalogVersion,
    turnNo: row.turnNo,
    you: { playerId: options.playerId, side: options.side },
    players: options.players,
    round: options.snapshot.round,
    actions: options.snapshot.actions,
    teams: options.snapshot.teams,
    turn: active ? options.snapshot.turn : null,
    outcome: row.status === "finished" ? (options.snapshot.outcome ?? row.outcome) : null,
    summary: row.status === "finished" ? options.snapshot.summary : null,
    reward: options.reward,
    log: options.log ?? [],
    createdAt: row.createdAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
    finishedAt: row.finishedAt ? row.finishedAt.toISOString() : null,
  };
}

/**
 * Приводит партию к текущему моменту: просроченная незавершённая партия
 * помечается expired до построения вида, чтобы клиент не пытался ходить.
 */
async function refreshStatus(queryable: Queryable, row: SessionRow): Promise<SessionRow> {
  if (row.status !== "waiting" && row.status !== "active") return row;
  if (row.expiresAt.getTime() > Date.now()) return row;

  await queryable.query(
    `UPDATE public.battle_sessions
        SET status = 'expired', finished_at = now(), updated_at = now()
      WHERE id = $1 AND status IN ('waiting', 'active')`,
    [row.id],
  );
  return { ...row, status: "expired", finishedAt: row.finishedAt ?? new Date() };
}

/** Текущее состояние партии для участника. */
export async function loadBattle(
  queryable: Queryable,
  playerId: string,
  sessionId: string,
): Promise<BattlePayload> {
  const loaded = await loadSessionRow(queryable, sessionId);
  if (!loaded) throw new BattleError("not-found");

  const side = sideOf(loaded, playerId);
  if (side === null) throw new BattleError("not-a-participant");

  const row = await refreshStatus(queryable, loaded);
  const [actions, players, reward] = await Promise.all([
    loadActions(queryable, sessionId),
    loadParticipants(queryable, row),
    loadReward(queryable, sessionId, playerId),
  ]);

  if (!row.teamB) {
    // Ожидание соперника: бой ещё не начался, показываем только состав игрока.
    return {
      battle: composeView(row, {
        playerId,
        side,
        snapshot: {
          round: 0,
          actions: 0,
          teams: { a: previewTeam(teamSpecs(row.teamA), 0), b: [] },
          turn: null,
          outcome: null,
          summary: null,
        },
        players,
        reward,
      }),
    };
  }

  const replay = replayBattle({
    seed: row.seed,
    teamA: teamSpecs(row.teamA),
    teamB: teamSpecs(row.teamB),
    actions: storedActions(actions),
  });
  const snapshot = battleSnapshot(replay);

  return {
    battle: composeView(row, {
      playerId,
      side,
      snapshot: {
        round: snapshot.round,
        actions: snapshot.actions,
        teams: { a: snapshot.teams[0], b: snapshot.teams[1] },
        turn: snapshot.turn,
        outcome: snapshot.outcome,
        summary: snapshot.summary,
      },
      players,
      reward,
      log: replay.log.slice(-BATTLE_LOG_LIMIT),
    }),
  };
}

/** Партия игрока для восстановления после перезагрузки: последняя по времени. */
export async function currentBattle(
  player: CurrentPlayer,
  pool: Pool = getPool(),
): Promise<BattlePayload | null> {
  await expirePlayerBattles(pool, player.id);
  const result = await pool.query<{ id: string }>(
    `SELECT id::text AS id
       FROM public.battle_sessions
      WHERE player_a = $1 OR player_b = $1
      ORDER BY created_at DESC
      LIMIT 1`,
    [player.id],
  );
  const sessionId = result.rows[0]?.id;
  return sessionId ? loadBattle(pool, player.id, sessionId) : null;
}

async function createBattleRow(
  client: PoolClient,
  playerId: string,
  mode: BattleMode,
  teamA: CardSpec[],
): Promise<string> {
  const seed = randomBytes(32).toString("hex");
  const teamB = mode === "pve" ? opponentTeam(seed, teamA) : null;
  const status = mode === "pve" ? "active" : "waiting";
  const ttl = mode === "pve" ? BATTLE_TTL_SECONDS.pve : BATTLE_TTL_SECONDS.pvpWaiting;

  const inserted = await client.query<{ id: string }>(
    `INSERT INTO public.battle_sessions
       (mode, status, catalog_version, player_a, player_b, team_a, team_b, seed, expires_at)
     VALUES ($1, $2, $3, $4, NULL, $5::jsonb, $6::jsonb, $7, now() + make_interval(secs => $8))
     RETURNING id::text AS id`,
    [mode, status, catalog.version, playerId, teamJson(teamA), teamB ? teamJson(teamB) : null, seed, ttl],
  );

  const id = inserted.rows[0]?.id;
  if (!id) throw new Error("Не удалось создать партию.");
  return id;
}

/**
 * Создаёт партию: PvE стартует сразу против ИИ, PvP ждёт второго игрока.
 * Повторный запрос при уже идущем бое возвращает этот бой, а не создаёт второй.
 */
export async function createBattle(
  player: CurrentPlayer,
  input: { mode: unknown; cards: unknown },
  pool: Pool = getPool(),
): Promise<BattlePayload> {
  const mode = normalizeMode(input.mode);
  const cardIds = normalizeCards(input.cards);
  assertApprovedBattleCatalog();

  const client = await pool.connect();
  let committed = false;
  try {
    await client.query("BEGIN");
    await lockPlayer(client, player.id);
    await expirePlayerBattles(client, player.id);

    const existing = await findUnfinished(client, player.id);
    if (existing) {
      await client.query("COMMIT");
      committed = true;
      return { ...(await loadBattle(pool, player.id, existing)), replayed: true };
    }

    const teamA = await resolveTeam(client, player.id, cardIds);
    const sessionId = await createBattleRow(client, player.id, mode, teamA);

    if (mode === "pve") {
      // В раунде первым может ходить ИИ: доигрываем его ходы до игрока, иначе
      // партия «зависла» бы в ожидании хода, которого клиент не может сделать.
      const created = (await loadSessionRow(client, sessionId))!;
      const replay = replayBattle({
        seed: created.seed,
        teamA: teamSpecs(created.teamA),
        teamB: teamSpecs(created.teamB),
        actions: [],
      });
      const played = await playComputerFrom(client, sessionId, replay.session, replay.current, 0);

      if (!played.actor) {
        const summary = battleSummary(replay.session);
        await finishSession(client, created, played.turnNo, summary.winner, summary);
      } else if (played.turnNo > 0) {
        await client.query(
          `UPDATE public.battle_sessions SET turn_no = $2, updated_at = now() WHERE id = $1`,
          [sessionId, played.turnNo],
        );
      }
    }

    await client.query("COMMIT");
    committed = true;

    return loadBattle(pool, player.id, sessionId);
  } catch (error) {
    if (!committed) await client.query("ROLLBACK").catch(() => {});
    if (typeof error === "object" && error !== null && (error as { code?: string }).code === "23505") {
      throw new BattleError("in-progress");
    }
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Присоединение к PvP-партии. `sessionId` необязателен: без него берётся самая
 * старая партия, ожидающая соперника. Свою партию присоединить нельзя.
 */
export async function joinBattle(
  player: CurrentPlayer,
  input: { cards: unknown; sessionId?: unknown },
  pool: Pool = getPool(),
): Promise<BattlePayload> {
  const cardIds = normalizeCards(input.cards);
  const requested = input.sessionId === undefined ? null : requireUuid(input.sessionId, "not-found");
  assertApprovedBattleCatalog();

  const client = await pool.connect();
  let committed = false;
  try {
    await client.query("BEGIN");
    await lockPlayer(client, player.id);
    await expirePlayerBattles(client, player.id);

    const existing = await findUnfinished(client, player.id);
    if (existing) {
      await client.query("COMMIT");
      committed = true;
      return { ...(await loadBattle(pool, player.id, existing)), replayed: true };
    }

    const teamB = await resolveTeam(client, player.id, cardIds);
    const ttl = BATTLE_TTL_SECONDS.pvpActive;

    const updated = requested
      ? await client.query<{ id: string }>(
          `UPDATE public.battle_sessions
              SET player_b = $1,
                  team_b = $2::jsonb,
                  status = 'active',
                  expires_at = now() + make_interval(secs => $3),
                  updated_at = now()
            WHERE id = $4
              AND status = 'waiting'
              AND mode = 'pvp'
              AND player_a <> $1
              AND expires_at > now()
            RETURNING id::text AS id`,
          [player.id, teamJson(teamB), ttl, requested],
        )
      : await client.query<{ id: string }>(
          `UPDATE public.battle_sessions
              SET player_b = $1,
                  team_b = $2::jsonb,
                  status = 'active',
                  expires_at = now() + make_interval(secs => $3),
                  updated_at = now()
            WHERE id = (
              SELECT id FROM public.battle_sessions
               WHERE mode = 'pvp'
                 AND status = 'waiting'
                 AND player_a <> $1
                 AND expires_at > now()
               ORDER BY created_at
               LIMIT 1
               FOR UPDATE SKIP LOCKED
            )
            RETURNING id::text AS id`,
          [player.id, teamJson(teamB), ttl],
        );

    const sessionId = updated.rows[0]?.id;
    if (!sessionId) throw new BattleError(requested ? "not-found" : "no-waiting-battle");

    await client.query("COMMIT");
    committed = true;
    return loadBattle(pool, player.id, sessionId);
  } catch (error) {
    if (!committed) await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Ход игрока.
 *
 * Порядок проверок важен: сначала идемпотентность (повтор с тем же requestId
 * не делает второй ход), затем очередь хода, затем актуальность turnNo, и
 * только потом расчёт. Партия блокируется на время транзакции, поэтому
 * параллельные ходы выполняются строго по одному.
 */
export async function submitMove(
  player: CurrentPlayer,
  rawSessionId: string,
  input: { turn: unknown; action: unknown; target?: unknown; requestId: unknown },
  pool: Pool = getPool(),
): Promise<BattlePayload> {
  const sessionId = requireUuid(rawSessionId, "not-found");
  const requestId = normalizeRequestId(input.requestId);

  if (typeof input.turn !== "number" || !Number.isInteger(input.turn) || input.turn < 0) {
    throw new BattleError("invalid-request", { reason: "turn" });
  }
  if (input.action !== "basic" && input.action !== "special") {
    throw new BattleError("invalid-request", { reason: "action" });
  }
  const action: BattleActionKind = input.action;
  const target = input.target === undefined || input.target === null ? undefined : input.target;
  if (target !== undefined && typeof target !== "string") {
    throw new BattleError("invalid-request", { reason: "target" });
  }
  const intent: BattleIntent = target === undefined ? { action } : { action, target };

  const client = await pool.connect();
  let committed = false;
  const commit = async (): Promise<void> => {
    await client.query("COMMIT");
    committed = true;
  };

  try {
    await client.query("BEGIN");
    const locked = await lockSessionRow(client, sessionId);
    if (!locked) throw new BattleError("not-found");

    const side = sideOf(locked, player.id);
    if (side === null) throw new BattleError("not-a-participant");

    const row = await refreshStatus(client, locked);
    if (row.status === "waiting") throw new BattleError("not-started");
    if (row.status === "expired") {
      // Истечение срока — реальное изменение партии: его нужно зафиксировать,
      // иначе отказ откатит и саму пометку expired.
      await commit();
      throw new BattleError("expired");
    }
    if (row.status !== "active") throw new BattleError("finished", { outcome: row.outcome });
    if (!row.teamB) throw new BattleError("not-started");

    const actions = await loadActions(client, sessionId);
    // Повтор узнаётся по паре «запрос + сторона»: чужой запрос с тем же
    // идентификатором не может считаться повтором хода этого игрока.
    if (actions.some((entry) => entry.requestId === requestId && entry.side === side)) {
      await commit();
      return { ...(await loadBattle(pool, player.id, sessionId)), replayed: true };
    }

    const replay = replayBattle({
      seed: row.seed,
      teamA: teamSpecs(row.teamA),
      teamB: teamSpecs(row.teamB),
      actions: storedActions(actions),
    });

    if (replay.finished || !replay.current) throw new BattleError("finished");
    if (replay.current.side !== side) {
      throw new BattleError("not-your-turn", { turnNo: replay.applied, side: replay.current.side });
    }
    if (replay.applied !== input.turn) {
      throw new BattleError("stale-turn", { turnNo: replay.applied });
    }

    const problem = intentProblem(replay, intent);
    if (problem) throw new BattleError("invalid-move", { reason: problem });

    let turnNo = replay.applied + 1;
    await insertAction(client, sessionId, turnNo, side, requestId, intent);
    applyIntent(replay, intent);

    let next = sessionNextActor(replay.session);

    if (row.mode === "pve") {
      const played = await playComputerFrom(client, sessionId, replay.session, next, turnNo);
      turnNo = played.turnNo;
      next = played.actor;
    }

    if (!next) {
      const summary = battleSummary(replay.session);
      await finishSession(client, row, turnNo, summary.winner, summary);
    } else {
      const ttl = row.mode === "pvp" ? BATTLE_TTL_SECONDS.pvpActive : BATTLE_TTL_SECONDS.pve;
      await client.query(
        `UPDATE public.battle_sessions
            SET turn_no = $2,
                updated_at = now(),
                expires_at = now() + make_interval(secs => $3)
          WHERE id = $1`,
        [sessionId, turnNo, ttl],
      );
    }

    await commit();
    return loadBattle(pool, player.id, sessionId);
  } catch (error) {
    if (!committed) await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

/** Отказ от боя: партия закрывается без итога и без награды. */
export async function resignBattle(
  player: CurrentPlayer,
  rawSessionId: string,
  pool: Pool = getPool(),
): Promise<BattlePayload> {
  const sessionId = requireUuid(rawSessionId, "not-found");

  const client = await pool.connect();
  let committed = false;
  try {
    await client.query("BEGIN");
    const locked = await lockSessionRow(client, sessionId);
    if (!locked) throw new BattleError("not-found");
    if (sideOf(locked, player.id) === null) throw new BattleError("not-a-participant");
    if (locked.status !== "waiting" && locked.status !== "active") {
      throw new BattleError(locked.status === "finished" ? "finished" : "expired");
    }

    await client.query(
      `UPDATE public.battle_sessions
          SET status = 'abandoned', finished_at = now(), updated_at = now()
        WHERE id = $1`,
      [sessionId],
    );
    await client.query("COMMIT");
    committed = true;

    return loadBattle(pool, player.id, sessionId);
  } catch (error) {
    if (!committed) await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export type BattleHistoryEntry = {
  id: string;
  mode: BattleMode;
  status: BattleStatus;
  outcome: BattleOutcomeKind | null;
  side: 0 | 1;
  opponent: string | null;
  createdAt: string;
  finishedAt: string | null;
  summary: BattleSummary | null;
};

/** История боёв игрока для профиля. Награды и экономика не затрагиваются. */
export async function listBattleHistory(
  playerId: string,
  pool: Pool = getPool(),
  limit = 20,
): Promise<BattleHistoryEntry[]> {
  const safeLimit = Math.min(Math.max(Math.trunc(limit) || 20, 1), 50);
  const result = await pool.query<
    BattleHistoryEntry & { createdAt: Date; finishedAt: Date | null; summary: BattleSummary | null }
  >(
    `SELECT s.id::text AS id,
            s.mode,
            s.status,
            s.outcome,
            CASE WHEN s.player_a = $1 THEN 0 ELSE 1 END AS side,
            opponent.display_name AS opponent,
            s.created_at AS "createdAt",
            s.finished_at AS "finishedAt",
            s.result AS summary
       FROM public.battle_sessions AS s
       LEFT JOIN public.players AS opponent
         ON opponent.id = CASE WHEN s.player_a = $1 THEN s.player_b ELSE s.player_a END
      WHERE s.player_a = $1 OR s.player_b = $1
      ORDER BY s.created_at DESC
      LIMIT $2`,
    [playerId, safeLimit],
  );

  return result.rows.map((row) => ({
    id: row.id,
    mode: row.mode,
    status: row.status,
    outcome: row.outcome,
    side: Number(row.side) === 1 ? 1 : 0,
    opponent: row.opponent ?? null,
    createdAt: row.createdAt.toISOString(),
    finishedAt: row.finishedAt ? row.finishedAt.toISOString() : null,
    summary: row.summary ?? null,
  }));
}

/**
 * Сводка боёв игрока для профиля.
 *
 * Считается по всей истории, а не по последним матчам: один агрегирующий
 * запрос по `battle_sessions` (по индексам игрока) и дневная сумма опыта из
 * `battle_rewards`. Только чтение: экономика, награды и правила не затрагиваются.
 */
export type BattleStats = {
  /** Общий опыт игрока (players.xp). */
  xp: number;
  /** Опыт, полученный в боях за текущие сутки UTC. */
  xpToday: number;
  /** Дневной потолок боевого опыта. */
  dailyCap: number;
  battles: {
    /** Завершённые бои (победы + поражения + ничьи). */
    total: number;
    wins: number;
    losses: number;
    draws: number;
    /** Завершённые PvE-бои. */
    pve: number;
    /** Завершённые PvP-бои. */
    pvp: number;
    /** Незавершённые партии: ожидание соперника или идущий бой. */
    unfinished: number;
  };
};

export async function battleStats(playerId: string, pool: Pool = getPool()): Promise<BattleStats> {
  const [totals, xpToday, xp] = await Promise.all([
    pool.query<{
      total: number;
      wins: number;
      losses: number;
      draws: number;
      pve: number;
      pvp: number;
      unfinished: number;
    }>(
      `WITH mine AS (
         SELECT mode,
                status,
                outcome,
                CASE WHEN player_a = $1 THEN 0 ELSE 1 END AS side
           FROM public.battle_sessions
          WHERE player_a = $1 OR player_b = $1
       )
       SELECT COUNT(*) FILTER (WHERE status = 'finished')::int AS total,
              COUNT(*) FILTER (
                WHERE status = 'finished'
                  AND outcome <> 'draw'
                  AND ((side = 0 AND outcome = 'win_a') OR (side = 1 AND outcome = 'win_b'))
              )::int AS wins,
              COUNT(*) FILTER (
                WHERE status = 'finished'
                  AND outcome <> 'draw'
                  AND ((side = 0 AND outcome = 'win_b') OR (side = 1 AND outcome = 'win_a'))
              )::int AS losses,
              COUNT(*) FILTER (WHERE status = 'finished' AND outcome = 'draw')::int AS draws,
              COUNT(*) FILTER (WHERE status = 'finished' AND mode = 'pve')::int AS pve,
              COUNT(*) FILTER (WHERE status = 'finished' AND mode = 'pvp')::int AS pvp,
              COUNT(*) FILTER (WHERE status IN ('waiting', 'active'))::int AS unfinished
         FROM mine`,
      [playerId],
    ),
    battleXpToday(pool, playerId),
    pool.query<{ xp: number }>(`SELECT xp FROM public.players WHERE id = $1`, [playerId]),
  ]);

  const row = totals.rows[0];
  return {
    xp: Number(xp.rows[0]?.xp ?? 0),
    xpToday,
    dailyCap: BATTLE_XP.dailyCap,
    battles: {
      total: Number(row?.total ?? 0),
      wins: Number(row?.wins ?? 0),
      losses: Number(row?.losses ?? 0),
      draws: Number(row?.draws ?? 0),
      pve: Number(row?.pve ?? 0),
      pvp: Number(row?.pvp ?? 0),
      unfinished: Number(row?.unfinished ?? 0),
    },
  };
}

export { outcomeKind };
