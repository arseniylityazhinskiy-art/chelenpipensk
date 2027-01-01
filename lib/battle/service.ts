import "server-only";
import { grantLevels } from "@/lib/game/level-grants";
import { ensureStarterPacks } from "@/lib/game/starter-packs";
import { randomBytes, randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import catalog from "@/lib/catalog.json";
import { restDuration } from "@/lib/game/card-rest";
import { getPool } from "@/lib/db";
import type { CurrentPlayer } from "@/lib/auth/session";
import type {
  BattleAbility,
  BattlePayload,
  ComputerStep,
  BattleFighter,
  BattleHistoryEntry,
  BattleIntent,
  BattleLogEntry,
  BattleMode,
  BattleOutcomeKind,
  BattleStatus,
  BattleSummary,
  BattleTurn,
  BattleView,
  FighterEffect,
} from "@/lib/battle-client/types";
import {
  BattleRuleError,
  abilityState,
  abilityTargetKind,
  applyAction,
  cardOf,
  chooseAiAction,
  createBattle as createEngineBattle,
  effectiveAtk,
  effectiveSpd,
  replayBattle,
  summary,
  TEAM_SIZE,
  type BattleAction,
  type BattleState,
  type FighterState,
  type StoredAction,
} from "./v11";
import { opponentTeam } from "./v11/opponent";
import { basicDamage, CURRENT_RULES, type RulesVersion, CARD_V11_BY_ID } from "./v11/cards";

/**
 * Серверная служба боёв v1.1.
 *
 * Все расчёты выполняются здесь: клиент присылает только намерение
 * (`attack` / `ability` / `defend` / `pass` и uid цели). Состояние боя в базе
 * не хранится — оно восстанавливается из seed и журнала действий, поэтому
 * сохранение и восстановление партии полностью детерминированы.
 *
 * Защита от подделок и гонок:
 *   1) `FOR UPDATE` строки партии сериализует ходы одной партии;
 *   2) `FOR UPDATE` строки игрока не даёт завести второй незавершённый бой;
 *   3) уникальные индексы (`battle_actions(session_id, turn_no)`,
 *      `battle_actions(session_id, request_id)`, частичные индексы активных
 *      партий, `battle_rewards`) отсекают повторы на уровне данных.
 *
 * Опыт начисляется один раз при завершении.
 */

export const BATTLE_MODES = ["pve", "pvp"] as const;

export const BATTLE_STATUSES = ["waiting", "active", "finished", "abandoned", "expired"] as const;

/** Срок жизни незавершённой партии. Продлевается каждым ходом. */
export const BATTLE_TTL_SECONDS = {
  pve: 2 * 60 * 60,
  pvpWaiting: 10 * 60,
  pvpActive: 2 * 60 * 60,
} as const;

export const BATTLE_XP = {
  win: 30,
  draw: 25,
  loss: 20,
} as const;

/** Предохранитель: столько действий ИИ сервер сделает за один запрос максимум. */
const MAX_COMPUTER_ACTIONS = 64;

/** Сколько последних записей журнала отдаётся клиенту. */
export const BATTLE_LOG_LIMIT = 40;

/** Минимальный размер колоды для PvP (Freeze §4, Combat Spec §5). */
export const PVP_MIN_DECK_SIZE = 6;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CARD_ID_PATTERN = /^C\d{3}$/;
const UID_PATTERN = /^[01]-[0-2]$/;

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

export class BattleError extends Error {
  constructor(
    readonly code: BattleErrorCode,
    readonly details: Record<string, unknown> = {},
  ) {
    super(code);
    this.name = "BattleError";
  }
}

export class BattleIntegrityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BattleIntegrityError";
  }
}

export type BattlePlayerView = { id: string; displayName: string };

export type { BattlePayload } from "@/lib/battle-client/types";

export type CreateBattleInput = { mode: BattleMode; cards: string[] };
export type JoinBattleInput = { cards: string[]; sessionId?: string };
export type SubmitMoveInput = {
  /** Номер последнего действия, который видел клиент. */
  turn: number;
  action: BattleIntent;
  requestId: string;
};

type SessionRow = {
  rules: RulesVersion;
  usesCardRest: boolean;
  isPrivate: boolean;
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
  firstDeadline: number | null;
  expiresAt: Date;
  createdAt: Date;
  finishedAt: Date | null;
};

type ActionRow = { turnNo: number; side: number; requestId: string; decision: unknown };
type StoredActionRow = { uid: string; action: BattleIntent };
type RewardRow = { amount: number; xp: number; level: number | null; packs: number | null };
type PlayerRow = { id: string; displayName: string };

const SESSION_COLUMNS = `id::text AS id,
         rules_version AS rules,
         uses_card_rest AS "usesCardRest",
         is_private AS "isPrivate",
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
         team_b #> '{0,pvpFirstDeadline}' AS "firstDeadline",
         expires_at AS "expiresAt",
         created_at AS "createdAt",
         finished_at AS "finishedAt"`;

type Queryable = Pick<Pool, "query">;

function cardIdsOf(value: unknown): string[] {
  if (!Array.isArray(value)) throw new BattleIntegrityError("состав боя испорчен");
  return value.map((entry) => {
    const cardId = typeof entry === "object" && entry !== null ? (entry as { cardId?: unknown }).cardId : undefined;
    if (typeof cardId !== "string" || !CARD_V11_BY_ID[cardId]) {
      throw new BattleIntegrityError("состав боя испорчен");
    }
    return cardId;
  });
}

function teamJson(team: readonly string[]): string {
  return JSON.stringify(team.map((cardId) => ({ cardId })));
}

export function normalizeCards(value: unknown): string[] {
  if (!Array.isArray(value) || value.length !== TEAM_SIZE) {
    throw new BattleError("invalid-team", { reason: `нужно ровно ${TEAM_SIZE} карты` });
  }
  const cards = value.map((entry) => {
    if (typeof entry !== "string" || !CARD_ID_PATTERN.test(entry) || !CARD_V11_BY_ID[entry]) {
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

/** Разбор намерения: единственное, что клиент присылает по игровой логике. */
export function normalizeIntent(value: unknown): BattleIntent {
  if (typeof value !== "object" || value === null) throw new BattleError("invalid-request", { reason: "action" });
  const record = value as Record<string, unknown>;
  if ("clock" in record || "timeout" in record || "system" in record) {
    throw new BattleError("invalid-request", { reason: "action" });
  }
  const kind = record.kind;
  if (kind !== "attack" && kind !== "ability" && kind !== "defend" && kind !== "pass") {
    throw new BattleError("invalid-request", { reason: "action" });
  }
  if (record.allyTarget !== undefined && Object.keys(record).some(key => !["kind", "target", "allyTarget"].includes(key))) {
    throw new BattleError("invalid-request", { reason: "target" });
  }
  const target = record.target;
  if (target !== undefined && (typeof target !== "string" || !UID_PATTERN.test(target))) {
    throw new BattleError("invalid-request", { reason: "target" });
  }
  if (target !== undefined && (kind === "defend" || kind === "pass")) {
    throw new BattleError("invalid-request", { reason: "target" });
  }
  const allyTarget = record.allyTarget;
  if (allyTarget !== undefined) {
    if (kind !== "ability" || typeof allyTarget !== "string" || !UID_PATTERN.test(allyTarget) ||
        target === undefined || allyTarget[0] === target[0]) {
      throw new BattleError("invalid-request", { reason: "target" });
    }
    return { kind, target, allyTarget };
  }
  return target === undefined ? { kind } : { kind, target };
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

/** Уборка просроченных партий по всему кластеру (cron/обслуживание). */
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

async function deckSize(client: PoolClient, playerId: string): Promise<number> {
  const result = await client.query<{ count: number }>(
    `SELECT count(*)::int AS count
       FROM public.player_deck_cards AS dc
       JOIN public.player_decks AS d ON d.id = dc.deck_id
      WHERE d.player_id = $1 AND d.catalog_version = $2`,
    [playerId, catalog.version],
  );
  return Number(result.rows[0]?.count ?? 0);
}

/** Карты команды обязаны лежать в колоде игрока и принадлежать ему. */
async function resolveTeam(client: PoolClient, playerId: string, cardIds: string[]): Promise<string[]> {
  try {
    createEngineBattle({ seed: "team-check", teamA: cardIds, teamB: cardIds });
  } catch (error) {
    throw new BattleError("invalid-team", {
      reason: error instanceof Error ? error.message : "состав не проходит правила",
    });
  }

  const result = await client.query<{ cardId: string; rest: number }>(
    `SELECT dc.card_id AS "cardId", pc.rest_remaining AS rest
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
  if (result.rows.some(card => card.rest > 0)) {
    throw new BattleError("invalid-team", { reason: "карта отдыхает, выбери другую тройку" });
  }
  return cardIds;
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

function parseStoredAction(value: unknown): StoredActionRow {
  if (typeof value !== "object" || value === null) throw new BattleIntegrityError("действие испорчено");
  const record = value as Record<string, unknown>;
  const uid = record.uid;
  const action = record.action;
  if (typeof uid !== "string" || !UID_PATTERN.test(uid)) throw new BattleIntegrityError("действие испорчено");
  if (typeof action !== "object" || action === null) throw new BattleIntegrityError("действие испорчено");
  try {
    return { uid, action: normalizeIntent(action) };
  } catch {
    throw new BattleIntegrityError("действие испорчено");
  }
}

function storedActions(rows: readonly ActionRow[]): StoredAction[] {
  return rows.map((row) => {
    const parsed = parseStoredAction(row.decision);
    return { uid: parsed.uid, action: parsed.action as BattleAction };
  });
}

async function insertAction(
  client: PoolClient,
  sessionId: string,
  turnNo: number,
  side: 0 | 1,
  requestId: string,
  uid: string,
  action: BattleAction,
  clock?: TurnClock,
): Promise<void> {
  await client.query(
    `INSERT INTO public.battle_actions (session_id, turn_no, side, request_id, decision)
     VALUES ($1, $2, $3, $4, $5::jsonb)`,
    [sessionId, turnNo, side, requestId, JSON.stringify({ uid, action, clock })],
  );
}

/* ------------------------------------------------------------------ */
/* Восстановление и публичное состояние                                */
/* ------------------------------------------------------------------ */

function restoreBattle(row: SessionRow, teamA: string[], teamB: string[], actions: readonly ActionRow[]): BattleState {
  const replay = replayBattle({ seed: row.seed, rules: row.rules, teamA, teamB, actions: storedActions(actions) });
  if (replay.problem) {
    throw new BattleIntegrityError(`журнал действий испорчен: ${replay.problem.message}`);
  }
  return replay.state;
}

function abilityView(state: BattleState, fighter: FighterState, active: boolean): BattleAbility {
  const card = cardOf(fighter.cardId, state.rules);
  const info = abilityState(state, fighter);
  const remaining = Math.max(0, fighter.cooldownReadyTurn - fighter.turnsTaken - 1);
  return {
    name: card.name,
    category: card.ability.category,
    cost: card.ability.cost,
    cooldown: card.ability.cooldown,
    remaining,
    ready: remaining === 0,
    usable: active ? info.usable : false,
    reason: active ? info.reason : null,
    requiresTarget: abilityTargetKind(card.ability) !== null,
  };
}

function fighterView(state: BattleState, fighter: FighterState, active: boolean): BattleFighter {
  const effects: FighterEffect[] = fighter.effects.map((effect) => ({
    id: effect.id,
    value: effect.value,
    turns: effect.turns,
  }));
  return {
    uid: fighter.uid,
    side: fighter.side,
    cardId: fighter.cardId,
    characterId: cardOf(fighter.cardId, state.rules).characterId,
    name: fighter.name,
    rarity: cardOf(fighter.cardId, state.rules).rarity,
    hp: fighter.hp,
    maxHp: fighter.maxHp,
    shield: fighter.shield,
    alive: fighter.alive,
    defending: fighter.defending,
    atk: basicDamage(effectiveAtk(fighter), state.rules),
    spd: effectiveSpd(fighter),
    effects,
    ability: abilityView(state, fighter, active && state.activeUid === fighter.uid),
  };
}

function turnView(state: BattleState): BattleTurn | null {
  if (state.status !== "active" || !state.activeUid) return null;
  const actor = state.fighters[state.activeUid];
  if (!actor) return null;
  const enemies = Object.values(state.fighters)
    .filter((fighter) => fighter.alive && fighter.side !== actor.side)
    .map((fighter) => fighter.uid);
  const allies = Object.values(state.fighters)
    .filter((fighter) => fighter.alive && fighter.side === actor.side)
    .map((fighter) => fighter.uid);
  return {
    actorUid: actor.uid,
    side: actor.side,
    round: state.round,
    od: state.od,
    canAttack: state.od >= 1 && enemies.length > 0,
    ability: abilityView(state, actor, true),
    targets: {
      // Списки всегда содержат всех живых противников и союзников: базовой
      // атаке нужны противники независимо от цели способности, а способность
      // сама проверяет допустимый вид цели на сервере.
      enemy: enemies,
      ally: allies,
    },
  };
}

function outcomeKind(winner: BattleState["winner"]): BattleOutcomeKind | null {
  if (winner === null) return null;
  if (winner === "draw") return "draw";
  return winner === 0 ? "win_a" : "win_b";
}

function summaryView(state: BattleState, actions: number): BattleSummary {
  const base = summary(state);
  return {
    winner: outcomeKind(base.winner),
    rounds: base.rounds,
    actions,
    endedBy: base.endedBy,
    deaths: base.deaths,
    hpLeft: base.hpLeft,
  };
}

/* ------------------------------------------------------------------ */
/* XP                                                                  */
/* ------------------------------------------------------------------ */

/**
 * Сколько боевого опыта игрок уже получил за текущие сутки UTC.
 *
 * Границы суток считаются по UTC, а не по `TimeZone` сессии PostgreSQL:
 * `now() AT TIME ZONE 'UTC'` даёт настенное время UTC, `date_trunc('day', …)`
 * отрезает от него полночь, а обратное `AT TIME ZONE 'UTC'` превращает её в
 * `timestamptz`. Без этих преобразований `date_trunc('day', now())` зависел бы
 * от настройки сервера. Это только статистика.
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

async function awardXp(client: PoolClient, row: SessionRow, outcome: BattleOutcomeKind, technical: boolean): Promise<void> {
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
    if (technical && participant.side !== (outcome === "win_a" ? 0 : 1)) continue;
    const amount = xpForOutcome(outcome, participant.side);
    if (amount <= 0) continue;

    const inserted = await client.query(
      `INSERT INTO public.battle_rewards (session_id, player_id, request_id, reward_kind, amount)
       VALUES ($1, $2, $3, 'xp', $4)
       ON CONFLICT (session_id, player_id, reward_kind) DO NOTHING
       RETURNING id`,
      [row.id, participant.playerId, randomUUID(), amount],
    );
    if ((inserted.rowCount ?? 0) > 0) {
      const updated = await client.query<{ xp:number }>(
        `UPDATE public.players SET xp = xp + $2, updated_at = now() WHERE id = $1 RETURNING xp`,
        [participant.playerId, amount],
      );
      const xp = updated.rows[0].xp;
      if (xp >= 100) {
        await ensureStarterPacks(client, participant.playerId);
        await grantLevels(client, participant.playerId, xp, { id: row.id, gained: amount });
      }
    }
  }
}

// Called only after winning the active -> terminal transition in this transaction.
// Inventory rows survive crafting to zero. The AI has no inventory.
async function applyRest(client: PoolClient, row: SessionRow, forfeiter?: string) {
  if (!row.usesCardRest || row.status !== "active") return;
  for (const [player, team] of [[row.playerA, row.teamA], [row.playerB, row.teamB]] as const) {
    if (!player || (forfeiter && player !== forfeiter)) continue;
    const used = Object.fromEntries(cardIdsOf(team).map(id => {
      const card = catalog.cards.find(c => c.id === id);
      if (!card) throw new BattleIntegrityError("неизвестная карта состава");
      return [id, restDuration(card.rarity)];
    }));
    await client.query(
      `UPDATE public.player_collection
          SET rest_remaining = COALESCE(($3::jsonb ->> card_id)::smallint, rest_remaining - 1)
        WHERE player_id = $1 AND catalog_version = $2
          AND ($3::jsonb ? card_id OR ($4 AND rest_remaining > 0))`,
      [player, row.catalogVersion, JSON.stringify(used), !forfeiter],
    );
  }
}

async function finishSession(
  client: PoolClient,
  row: SessionRow,
  turnNo: number,
  state: BattleState,
  timeout?: { winner: 0 | 1 | undefined },
): Promise<void> {
  const technicalWinner = timeout?.winner;
  const outcome = outcomeKind(technicalWinner ?? state.winner);
  const result = summaryView(state, turnNo);
  if (technicalWinner !== undefined) {
    result.endedBy = "timeout";
    result.winner = outcome;
  }
  if (!outcome) throw new BattleIntegrityError("бой завершился без исхода");
  const finished = await client.query(
    `UPDATE public.battle_sessions
        SET status = 'finished',
            outcome = $2,
            result = $3::jsonb,
            turn_no = $4,
            finished_at = now(),
            updated_at = now()
      WHERE id = $1 AND status = 'active'`,
    [row.id, outcome, JSON.stringify(result), turnNo],
  );
  if (finished.rowCount !== 1) throw new BattleIntegrityError("бой уже завершён");
  await awardXp(client, { ...row, outcome }, outcome, technicalWinner !== undefined);
  if (technicalWinner !== undefined) {
    const loser = technicalWinner === 0 ? row.playerB : row.playerA;
    if (loser) await applyRest(client, row, loser);
  } else if (result.endedBy === "wipe" || result.endedBy === "rounds") {
    await applyRest(client, row);
  }

  // Даже если автопас исчерпал раунды, завершение по таймеру не даёт наборов.
  if (timeout || state.status !== "finished" || (result.endedBy !== "wipe" && result.endedBy !== "rounds")) return;
  const winner = outcome === "win_a" ? row.playerA : outcome === "win_b" && row.mode === "pvp" ? row.playerB : null;
  if (!winner) return;
  const packs = row.mode === "pvp" ? 2 : 1;
  await ensureStarterPacks(client, winner);
  const wallet = await client.query(
    `UPDATE public.player_wallets SET pack_count = pack_count + $2, updated_at = now() WHERE player_id = $1`,
    [winner, packs],
  );
  if (wallet.rowCount !== 1) throw new BattleIntegrityError("нет кошелька победителя");
  // Одна выдача на матч. PK журнала не зависит от клиентских request_id открытий.
  // При конфликте откатывается вся транзакция вместе с ходом, XP и балансом.
  await client.query(
    `INSERT INTO public.pack_transactions (id, player_id, request_id, kind, amount)
     VALUES ($1, $2, $3, 'battle_reward', $4)`,
    [row.id, winner, randomUUID(), packs],
  );
}

async function touchSession(client: PoolClient, sessionId: string, turnNo: number, ttl: number): Promise<void> {
  await client.query(
    `UPDATE public.battle_sessions
        SET turn_no = $2,
            updated_at = now(),
            expires_at = now() + make_interval(secs => $3)
      WHERE id = $1`,
    [sessionId, turnNo, ttl],
  );
}

/* ------------------------------------------------------------------ */
/* Представление партии                                                */
/* ------------------------------------------------------------------ */

async function loadParticipants(
  queryable: Queryable,
  row: SessionRow,
): Promise<{ a: BattlePlayerView; b: BattlePlayerView | null }> {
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
    `SELECT r.amount, p.xp, g.level, g.packs
       FROM public.battle_rewards AS r
       JOIN public.players AS p ON p.id = r.player_id
       LEFT JOIN LATERAL (
         SELECT max(xp_level) AS level, sum(amount)::int AS packs
           FROM public.pack_transactions
          WHERE player_id=r.player_id AND xp_level IS NOT NULL AND level_session=r.session_id
       ) g ON true
      WHERE r.session_id = $1 AND r.player_id = $2 AND r.reward_kind = 'xp'`,
    [sessionId, playerId],
  );
  const reward = result.rows[0];
  return reward ? { kind: "xp", amount: Number(reward.amount), xp: Number(reward.xp),
    ...(reward.level && reward.packs ? { levelUp: {level: reward.level, packs: reward.packs} } : {}) } : null;
}

type Snapshot = {
  round: number;
  actions: number;
  teams: { a: BattleFighter[]; b: BattleFighter[] };
  turn: BattleTurn | null;
  outcome: BattleOutcomeKind | null;
  summary: BattleSummary | null;
  log: BattleLogEntry[];
};

function previewFighter(uid: string, cardId: string, rules: RulesVersion): BattleFighter {
  const card = cardOf(cardId, rules);
  return {
    uid,
    side: 0,
    cardId,
    characterId: card.characterId,
    name: card.name,
    rarity: card.rarity,
    hp: card.hp,
    maxHp: card.hp,
    shield: 0,
    alive: true,
    defending: false,
    atk: basicDamage(card.atk, rules),
    spd: card.spd,
    effects: [],
    ability: {
      name: card.name,
      category: card.ability.category,
      cost: card.ability.cost,
      cooldown: card.ability.cooldown,
      remaining: 0,
      ready: true,
      usable: false,
      reason: null,
      requiresTarget: abilityTargetKind(card.ability) !== null,
    },
  };
}

function snapshotOf(state: BattleState | null, teamA: string[], teamB: string[], rules: RulesVersion = CURRENT_RULES): Snapshot {
  if (!state) {
    // Партия ждёт соперника: показываем только состав игрока.
    return {
      round: 0,
      actions: 0,
      teams: {
        a: teamA.map((cardId, index) => previewFighter(`0-${index}`, cardId, rules)),
        b: [],
      },
      turn: null,
      outcome: null,
      summary: null,
      log: [],
    };
  }
  const actions = state.log.filter((entry) => entry.type === "action").length;
  return {
    round: state.round,
    actions,
    teams: {
      a: teamA.map((_, index) => fighterView(state, state.fighters[`0-${index}`] as FighterState, true)),
      b: teamB.map((_, index) => fighterView(state, state.fighters[`1-${index}`] as FighterState, true)),
    },
    turn: turnView(state),
    outcome: state.status === "finished" ? outcomeKind(state.winner) : null,
    summary: state.status === "finished" ? summaryView(state, actions) : null,
    log: state.log.slice(-BATTLE_LOG_LIMIT) as BattleLogEntry[],
  };
}

function composeView(
  row: SessionRow,
  options: {
    playerId: string;
    side: 0 | 1;
    snapshot: Snapshot;
    players: { a: BattlePlayerView; b: BattlePlayerView | null };
    reward: BattleView["reward"];
  },
): BattleView {
  const active = row.status === "active";
  return {
    id: row.id,
    rules: row.rules,
    ...(row.isPrivate ? { isPrivate: true } : {}),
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
    log: options.snapshot.log,
    createdAt: row.createdAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
    finishedAt: row.finishedAt ? row.finishedAt.toISOString() : null,
  };
}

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

const TURN_MS = 60_000;
type TurnClock = { deadline: number; streak: [number, number]; timeout?: boolean };

function clockOf(action?: ActionRow): TurnClock | undefined {
  return (action?.decision as { clock?: TurnClock } | undefined)?.clock;
}

// До первой записи с clock нужен устойчивый маркер даже при пустом журнале.
// Состав хранится массивом JSON. Метка сессии в первом элементе не меняет
// cardId, порядок, журнал или TTL. cardIdsOf передаёт движку только идентификаторы.
// Вызываем под блокировкой строки при join или первом доступе к старой партии.
async function activateClock(client: PoolClient, id: string, now: number): Promise<number> {
  const deadline = now + TURN_MS;
  await client.query(
    `UPDATE public.battle_sessions
        SET team_b = jsonb_set(team_b, '{0,pvpFirstDeadline}', to_jsonb($2::bigint))
      WHERE id = $1`,
    [id, deadline],
  );
  return deadline;
}

// После пропуска отсчитываем 60 секунд от дедлайна, даже если опрос сильно запоздал.
async function advanceClock(client: PoolClient, row: SessionRow, actions: ActionRow[]) {
  if (actions.length !== row.turnNo) throw new BattleIntegrityError("нарушена нумерация действий");
  const now = Date.now();
  const last = clockOf(actions.at(-1));
  const streak: [number, number] = last ? [...last.streak] : [0, 0];
  let deadline = last?.deadline ?? row.firstDeadline ?? await activateClock(client, row.id, now);
  if (!Number.isSafeInteger(deadline)) throw new BattleIntegrityError("повреждён срок хода");
  const state = restoreBattle(row, cardIdsOf(row.teamA), cardIdsOf(row.teamB), actions);
  while (now >= deadline) {
    const uid = state.activeUid;
    if (!uid) throw new BattleIntegrityError("нет активного бойца");
    const side = state.fighters[uid]!.side;
    streak[side]++;
    deadline += TURN_MS;
    const clock = { deadline, streak: [...streak] as [number, number], timeout: true };
    const requestId = randomUUID();
    const action = { kind: "pass" } as const;
    const turnNo = actions.length + 1;
    await insertAction(client, row.id, turnNo, side, requestId, uid, action, clock);
    actions.push({ turnNo, side, requestId, decision: { uid, action, clock } });
    // Третий таймаут завершает бой до эффектов конца хода и проверки лимита раундов.
    const winner = streak[side] >= 3 ? (side === 0 ? 1 : 0) : undefined;
    if (winner === undefined) applyAction(state, uid, action);
    if (winner !== undefined || state.status === "finished") {
      await finishSession(client, row, turnNo, state, { winner });
      return { deadline, streak, now, state };
    }
  }
  if (actions.length !== row.turnNo) {
    await client.query("UPDATE public.battle_sessions SET turn_no=$2, updated_at=clock_timestamp() WHERE id=$1",
      [row.id, actions.length]);
  }
  return { deadline, streak, now, state };
}

export async function loadBattle(pool: Pool, playerId: string, sessionId: string): Promise<BattlePayload> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const payload = await readLocked(client, playerId, sessionId);
    await client.query("COMMIT");
    return payload;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function readLocked(queryable: PoolClient, playerId: string, sessionId: string): Promise<BattlePayload> {
  const loaded = await lockSessionRow(queryable, sessionId);
  if (!loaded) throw new BattleError("not-found");
  const side = sideOf(loaded, playerId);
  if (side === null) throw new BattleError("not-a-participant");
  let row = await refreshStatus(queryable, loaded);
  const actions = await loadActions(queryable, sessionId);
  const timing = row.mode === "pvp" && row.status === "active"
    ? await advanceClock(queryable, row, actions) : null;
  if (timing && actions.length !== row.turnNo) row = (await loadSessionRow(queryable, sessionId))!;
  const [players, reward] = await Promise.all([
    loadParticipants(queryable, row),
    loadReward(queryable, sessionId, playerId),
  ]);

  const teamA = cardIdsOf(row.teamA);
  const teamB = row.teamB ? cardIdsOf(row.teamB) : [];

  if (!row.teamB) {
    return {
      battle: composeView(row, {
        playerId,
        side,
        snapshot: snapshotOf(null, teamA, [], row.rules),
        players,
        reward,
      }),
    };
  }

  const result = row.result as BattleSummary | null;
  const technical = result?.endedBy === "timeout";
  const state = timing?.state ?? restoreBattle(row, teamA, teamB, technical ? actions.slice(0, -1) : actions);
  let index = 0;
  for (const entry of state.log) {
    if (entry.type === "action" && clockOf(actions[index++])?.timeout) entry.note = "timeout";
  }
  if (technical) {
    const actor = parseStoredAction(actions.at(-1)!.decision).uid;
    const turn = state.turns;
    const round = state.round;
    state.log.push({ type: "action", actor, turn, round, note: "timeout" },
      { type: "battle-end", actor, turn, round, note: "timeout" });
  }
  const snapshot = snapshotOf(state, teamA, teamB);
  if (technical) snapshot.summary = result;
  const battle = composeView(row, { playerId, side, snapshot, players, reward });
  if (row.status === "finished") {
    const grant = await queryable.query<{ amount: number }>(
      `SELECT amount FROM public.pack_transactions WHERE id=$1 AND player_id=$2 AND kind='battle_reward'`,
      [sessionId, playerId],
    );
    battle.packReward = grant.rows[0]?.amount ?? 0;
  }
  if (timing && row.status === "active") {
    battle.clock = { deadline: timing.deadline, serverNow: Date.now(), streak: timing.streak };
  }
  return { battle };
}

export async function currentBattle(player: CurrentPlayer, pool: Pool = getPool()): Promise<BattlePayload | null> {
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
  teamA: string[],
  isPrivate: boolean,
): Promise<string> {
  const seed = randomBytes(32).toString("hex");
  const teamB = mode === "pve" ? opponentTeam(seed, teamA) : null;
  const status = mode === "pve" ? "active" : "waiting";
  const ttl = mode === "pve" ? BATTLE_TTL_SECONDS.pve : BATTLE_TTL_SECONDS.pvpWaiting;

  const inserted = await client.query<{ id: string }>(
    `INSERT INTO public.battle_sessions
       (mode, status, catalog_version, player_a, player_b, team_a, team_b, seed, expires_at, is_private, uses_card_rest, rules_version)
     VALUES ($1, $2, $3, $4, NULL, $5::jsonb, $6::jsonb, $7, now() + make_interval(secs => $8), $9, true, $10)
     RETURNING id::text AS id`,
    [mode, status, catalog.version, playerId, teamJson(teamA), teamB ? teamJson(teamB) : null, seed, ttl, isPrivate, CURRENT_RULES],
  );

  const id = inserted.rows[0]?.id;
  if (!id) throw new Error("Не удалось создать партию.");
  return id;
}

/**
 * Ходы компьютера до возврата очереди игроку. Каждое действие ИИ попадает в
 * журнал: без этого партию нельзя восстановить один в один.
 */
// A concurrent request may advance the battle between COMMIT and loadBattle.
// Never attach a partial sequence to an unrelated final snapshot.
async function withComputerSteps(
  loaded: Promise<BattlePayload>, steps: ComputerStep[],
): Promise<BattlePayload> {
  const result = await loaded;
  const last = steps.at(-1);
  if (!last || last.turnNo + 1 !== result.battle.turnNo ||
      !["active", "finished"].includes(result.battle.status)) return result;
  return { ...result, computerSteps: steps };
}

async function playComputer(
  client: PoolClient,
  sessionId: string,
  state: BattleState,
  turnNo: number,
  steps: ComputerStep[],
): Promise<{ state: BattleState; turnNo: number }> {
  const current = state;
  let turns = turnNo;
  const team = (side: number) => Object.values(state.fighters).filter(f => f.side === side).map(f => f.cardId);
  const a = team(0), b = team(1);

  for (let guard = 0; guard < MAX_COMPUTER_ACTIONS; guard += 1) {
    if (current.status !== "active" || !current.activeUid) break;
    const actor = current.fighters[current.activeUid];
    if (!actor || actor.side !== 1) break;
    const uid = current.activeUid;
    const before = snapshotOf(current, a, b);
    const offset = current.log.length;
    let action: BattleAction;
    try {
      action = chooseAiAction(current, uid);
      applyAction(current, uid, action);
    } catch {
      action = { kind: "pass" };
      applyAction(current, uid, action);
    }
    // Do not mark the next actor's poison/burn ticks as targets of this action.
    const targets = new Set<string>();
    if (action.kind === "defend") targets.add(uid);
    if ("target" in action && action.target) targets.add(action.target);
    if (action.kind === "ability" && action.allyTarget) targets.add(action.allyTarget);
    for (const event of current.log.slice(offset)) {
      if (event.type === "turn-end" || event.type === "turn-start") break;
      if (event.target) targets.add(event.target);
    }
    if (before.turn) steps.push({
      turnNo: turns, kind: action.kind, targets: [...targets], turn: before.turn,
      teams: before.teams, round: before.round, actions: before.actions, log: before.log,
    });
    turns += 1;
    await insertAction(client, sessionId, turns, 1, randomUUID(), uid, action);
  }

  return { state: current, turnNo: turns };
}

export async function createBattle(
  player: CurrentPlayer,
  input: { mode: unknown; cards: unknown; isPrivate?: unknown },
  pool: Pool = getPool(),
): Promise<BattlePayload> {
  const mode = normalizeMode(input.mode);
  const { isPrivate = false } = input;
  if (typeof isPrivate !== "boolean" || (isPrivate && mode !== "pvp")) throw new BattleError("invalid-request");
  const cardIds = normalizeCards(input.cards);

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

    await client.query("SELECT id FROM public.player_decks WHERE player_id=$1 FOR UPDATE", [player.id]);
    if (mode === "pvp" && (await deckSize(client, player.id)) < PVP_MIN_DECK_SIZE) {
      throw new BattleError("invalid-team", { reason: `для PvP нужно минимум ${PVP_MIN_DECK_SIZE} карт в колоде` });
    }

    const teamA = await resolveTeam(client, player.id, cardIds);
    const sessionId = await createBattleRow(client, player.id, mode, teamA, isPrivate);

    const steps: ComputerStep[] = [];
    if (mode === "pve") {
      const created = (await loadSessionRow(client, sessionId)) as SessionRow;
      const teamB = cardIdsOf(created.teamB);
      const state = createEngineBattle({ rules: created.rules, seed: created.seed, teamA, teamB });
      const played = await playComputer(client, sessionId, state, 0, steps);
      if (played.state.status === "finished") {
        await finishSession(client, created, played.turnNo, played.state);
      } else if (played.turnNo > 0) {
        await touchSession(client, sessionId, played.turnNo, BATTLE_TTL_SECONDS.pve);
      }
    }

    await client.query("COMMIT");
    committed = true;
    return withComputerSteps(loadBattle(pool, player.id, sessionId), steps);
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

/** Присоединение к PvP-партии: по ссылке или автоподбор ожидающего соперника. */
// A link authorizes no reads of players, lineups or the battle log.
export async function invitationStatus(player: CurrentPlayer, id: string, pool = getPool()) {
  const result = await pool.query<{state: string}>(`
    SELECT CASE
      WHEN player_b IS NOT NULL THEN 'taken'
      WHEN status = 'abandoned' THEN 'cancelled'
      WHEN status = 'expired' OR expires_at <= clock_timestamp() THEN 'expired'
      WHEN status <> 'waiting' THEN 'taken'
      WHEN player_a = $2 THEN 'own'
      ELSE 'open' END AS state
    FROM public.battle_sessions WHERE id = $1 AND mode = 'pvp'`,
    [requireUuid(id, "not-found"), player.id]);
  return result.rows[0]?.state ?? "missing";
}

export async function joinBattle(
  player: CurrentPlayer,
  input: { cards: unknown; sessionId?: unknown },
  pool: Pool = getPool(),
): Promise<BattlePayload> {
  const cardIds = normalizeCards(input.cards);
  const requested = input.sessionId === undefined ? null : requireUuid(input.sessionId, "not-found");

  const client = await pool.connect();
  let committed = false;
  try {
    await client.query("BEGIN");
    await lockPlayer(client, player.id);
    await expirePlayerBattles(client, player.id);

    const existing = await findUnfinished(client, player.id);
    if (existing) {
      if (requested && existing !== requested.toLowerCase()) throw new BattleError("in-progress");
      if (requested) {
        const current = await loadSessionRow(client, existing);
        if (current?.playerA === player.id && current.status === "waiting") throw new BattleError("in-progress");
      }
      await client.query("COMMIT");
      committed = true;
      return { ...(await loadBattle(pool, player.id, existing)), replayed: true };
    }

    if (!requested) await client.query("SELECT id FROM public.player_decks WHERE player_id=$1 FOR UPDATE", [player.id]);
    if ((await deckSize(client, player.id)) < PVP_MIN_DECK_SIZE) {
      throw new BattleError("invalid-team", { reason: `для PvP нужно минимум ${PVP_MIN_DECK_SIZE} карт в колоде` });
    }

    // Lock decks before the session, just like craft. Deck removals lock
    // the deck row but not necessarily the player. Never reveal host cards.
    if (requested) {
      const host = await loadSessionRow(client, requested);
      if (!host || host.mode !== "pvp" || host.status !== "waiting" || host.playerA === player.id)
        throw new BattleError("not-found");
      await client.query("SELECT id FROM public.player_decks WHERE player_id IN ($1,$2) ORDER BY id FOR UPDATE",
        [host.playerA, player.id]);
      if (await deckSize(client, player.id) < PVP_MIN_DECK_SIZE) throw new BattleError("invalid-team");
      try {
        if (host.catalogVersion !== catalog.version || await deckSize(client, host.playerA) < PVP_MIN_DECK_SIZE)
          throw new BattleError("invalid-team");
        await resolveTeam(client, host.playerA, cardIdsOf(host.teamA));
      } catch (error) {
        if (!(error instanceof BattleError) || error.code !== "invalid-team") throw error;
        await client.query(`UPDATE public.battle_sessions SET status='abandoned', finished_at=now(), updated_at=now()
          WHERE id=$1 AND status='waiting' AND expires_at > clock_timestamp()`, [requested]);
        await client.query("COMMIT");
        committed = true;
        throw new BattleError("not-found");
      }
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
              AND expires_at > clock_timestamp()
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
              SELECT s.id FROM public.battle_sessions s
                JOIN public.player_decks d ON d.player_id=s.player_a AND d.catalog_version=s.catalog_version
               WHERE s.catalog_version=$4
                 AND (SELECT count(*) FROM public.player_deck_cards dc WHERE dc.deck_id=d.id) >= $5
                 AND (SELECT count(*) FROM public.player_deck_cards dc
                       JOIN public.player_collection pc ON pc.player_id=s.player_a
                        AND pc.catalog_version=s.catalog_version AND pc.card_id=dc.card_id
                       WHERE dc.deck_id=d.id AND pc.quantity>0 AND pc.rest_remaining=0
                         AND s.team_a @> jsonb_build_array(jsonb_build_object('cardId',dc.card_id))) = $6
                 AND mode = 'pvp'
                 AND NOT is_private
                 AND status = 'waiting'
                 AND player_a <> $1
                 AND expires_at > clock_timestamp()
               ORDER BY s.created_at
               LIMIT 1
               FOR UPDATE OF d,s SKIP LOCKED
            )
            RETURNING id::text AS id`,
          [player.id, teamJson(teamB), ttl, catalog.version, PVP_MIN_DECK_SIZE, TEAM_SIZE],
        );

    const sessionId = updated.rows[0]?.id;
    if (!sessionId) throw new BattleError(requested ? "not-found" : "no-waiting-battle");
    if (!requested) {
      // Read again under the deck lock in case a concurrent edit just committed.
      const host = await loadSessionRow(client, sessionId);
      if (!host || await deckSize(client, host.playerA) < PVP_MIN_DECK_SIZE)
        throw new BattleError("no-waiting-battle");
      try {
        await resolveTeam(client, host.playerA, cardIdsOf(host.teamA));
      } catch (error) {
        if (error instanceof BattleError && error.code === "invalid-team")
          throw new BattleError("no-waiting-battle");
        throw error;
      }
    }
    await activateClock(client, sessionId, Date.now());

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
 * Ход игрока. Один запрос — одно действие: за ход персонаж может сделать
 * несколько действий подряд, пока не кончатся ОД.
 */
export async function submitMove(
  player: CurrentPlayer,
  rawSessionId: string,
  input: { turn: unknown; action: unknown; requestId: unknown },
  pool: Pool = getPool(),
): Promise<BattlePayload> {
  const sessionId = requireUuid(rawSessionId, "not-found");
  const requestId = normalizeRequestId(input.requestId);
  const intent = normalizeIntent(input.action);

  if (typeof input.turn !== "number" || !Number.isInteger(input.turn) || input.turn < 0) {
    throw new BattleError("invalid-request", { reason: "turn" });
  }

  const client = await pool.connect();
  let committed = false;
  let activationOnly = false;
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
      // Истечение срока фиксируем в базе, иначе откат отменит пометку.
      await commit();
      throw new BattleError("expired");
    }
    if (row.status !== "active") throw new BattleError("finished", { outcome: row.outcome });
    if (!row.teamB) throw new BattleError("not-started");

    const actions = await loadActions(client, sessionId);
    const timing = row.mode === "pvp" ? await advanceClock(client, row, actions) : null;
    if (actions.length !== row.turnNo) {
      await commit();
      throw new BattleError("stale-turn", { turnNo: actions.length });
    }
    // Ошибка проверки намерения не должна отменять первую активацию старого боя.
    activationOnly = timing !== null && row.firstDeadline === null && !clockOf(actions.at(-1));
    const previous = actions.find(entry => entry.requestId === requestId && entry.side === side);
    if (previous) {
      const stored = parseStoredAction(previous.decision).action;
      if ((stored.allyTarget !== undefined || intent.allyTarget !== undefined) &&
          (stored.allyTarget !== intent.allyTarget || stored.target !== intent.target || previous.turnNo !== input.turn + 1)) {
        throw new BattleError("invalid-request", { reason: "requestId" });
      }
      await commit();
      return { ...(await loadBattle(pool, player.id, sessionId)), replayed: true };
    }

    const teamA = cardIdsOf(row.teamA);
    const teamB = cardIdsOf(row.teamB);
    const state = timing?.state ?? restoreBattle(row, teamA, teamB, actions);

    if (state.status !== "active" || !state.activeUid) throw new BattleError("finished", { outcome: row.outcome });
    const actor = state.fighters[state.activeUid];
    if (!actor) throw new BattleIntegrityError("активный боец не найден");
    if (actor.side !== side) throw new BattleError("not-your-turn", { side: actor.side });
    if (actions.length !== input.turn) throw new BattleError("stale-turn", { turnNo: actions.length });

    const turnsBefore = state.turns;
    const uid = actor.uid;
    let action: BattleAction;
    if (intent.kind === "attack") {
      if (!intent.target) throw new BattleError("invalid-request", { reason: "target" });
      action = { kind: "attack", target: intent.target };
    } else if (intent.kind === "ability") {
      action = { ...intent, kind: "ability" };
    } else {
      action = { kind: intent.kind };
    }

    try {
      applyAction(state, uid, action);
    } catch (error) {
      if (error instanceof BattleRuleError) throw new BattleError("invalid-move", { reason: error.message });
      throw error;
    }

    if (timing && state.turns !== turnsBefore) {
      timing.streak[side] = 0;
      timing.deadline = timing.now + TURN_MS;
    }
    const clock = timing ? { deadline: timing.deadline, streak: timing.streak } : undefined;
    activationOnly = false;
    await insertAction(client, sessionId, actions.length + 1, side, requestId, uid, action, clock);

    const steps: ComputerStep[] = [];
    let final = state;
    let turnNo = actions.length + 1;
    if (row.mode === "pve") {
      const played = await playComputer(client, sessionId, final, turnNo, steps);
      final = played.state;
      turnNo = played.turnNo;
    }

    if (final.status === "finished") {
      await finishSession(client, row, turnNo, final);
    } else {
      const ttl = row.mode === "pvp" ? BATTLE_TTL_SECONDS.pvpActive : BATTLE_TTL_SECONDS.pve;
      await touchSession(client, sessionId, turnNo, ttl);
    }

    await commit();
    return withComputerSteps(loadBattle(pool, player.id, sessionId), steps);
  } catch (error) {
    if (!committed && activationOnly && error instanceof BattleError) await commit();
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
  waitingOnly = false,
): Promise<BattlePayload> {
  const sessionId = requireUuid(rawSessionId, "not-found");

  const client = await pool.connect();
  let committed = false;
  try {
    await client.query("BEGIN");
    const locked = await lockSessionRow(client, sessionId);
    if (!locked) throw new BattleError("not-found");
    if (sideOf(locked, player.id) === null) throw new BattleError("not-a-participant");
    if (waitingOnly && locked.status !== "waiting") throw new BattleError("stale-turn");
    if (locked.status !== "waiting" && locked.status !== "active") {
      throw new BattleError(locked.status === "finished" ? "finished" : "expired");
    }

    if (locked.status === "active" && (await refreshStatus(client, locked)).status === "expired") {
      await client.query("COMMIT");
      committed = true;
      throw new BattleError("expired");
    }
    if (locked.mode === "pvp" && locked.status === "active") {
      const actions = await loadActions(client, sessionId);
      await advanceClock(client, locked, actions);
      if (actions.length !== locked.turnNo && (await loadSessionRow(client, sessionId))?.status === "finished") {
        await client.query("COMMIT");
        committed = true;
        return loadBattle(pool, player.id, sessionId);
      }
    }

    await client.query(
      `UPDATE public.battle_sessions
          SET status = 'abandoned', finished_at = now(), updated_at = now()
        WHERE id = $1`,
      [sessionId],
    );
    await applyRest(client, locked, player.id);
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
            s.result AS summary,
            COALESCE(p.amount, 0) AS "packReward"
       FROM public.battle_sessions AS s
       LEFT JOIN public.pack_transactions AS p
         ON s.status = 'finished' AND p.id = s.id AND p.player_id = $1 AND p.kind = 'battle_reward'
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
    packReward: row.packReward,
  }));
}

export type BattleStats = {
  xp: number;
  xpToday: number;
  levelPacks: number;
  battles: {
    total: number;
    wins: number;
    losses: number;
    draws: number;
    pve: number;
    pvp: number;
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
    pool.query<{ xp: number; packs: number }>(
      `SELECT xp, (SELECT COALESCE(sum(amount),0)::int FROM public.pack_transactions
                    WHERE player_id=$1 AND xp_level IS NOT NULL) AS packs
         FROM public.players WHERE id = $1`, [playerId]),
  ]);

  const row = totals.rows[0];
  return {
    xp: Number(xp.rows[0]?.xp ?? 0),
    xpToday,
    levelPacks: xp.rows[0]?.packs ?? 0,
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
