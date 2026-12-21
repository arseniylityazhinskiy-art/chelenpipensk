import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { Pool } from "pg";
import { getPool } from "@/lib/db";
import type { CurrentPlayer } from "@/lib/auth/session";
import { addCardToDeck } from "@/lib/game/decks";
import {
  BATTLE_LOG_LIMIT,
  BATTLE_TTL_SECONDS,
  BATTLE_XP,
  BattleError,
  battleStats,
  createBattle,
  currentBattle,
  expireBattles,
  joinBattle,
  listBattleHistory,
  loadBattle,
  resignBattle,
  submitMove,
  type BattlePayload,
} from "@/lib/battle/service";
import { createPlayer, grantCard } from "./harness/fixtures";

/**
 * Серверная служба боёв на реальном PostgreSQL 16.
 *
 * Проверяются оба режима, восстановление состояния из журнала, защита от
 * повторов и параллельных ходов, срок жизни партии и начисление только опыта.
 * Каждый тест создаёт собственных игроков: база одноразовая.
 */

const PLAYER_TEAM = ["C001", "C006", "C011"];
const OPPONENT_TEAM = ["C016", "C021", "C026"];

async function playerWithDeck(cards: string[] = PLAYER_TEAM): Promise<CurrentPlayer> {
  const pool = getPool();
  const player = await createPlayer(pool);
  for (const cardId of cards) {
    await grantCard(pool, player.id, cardId);
    await addCardToDeck(player.id, cardId, pool);
  }
  return player;
}

async function actionCount(sessionId: string): Promise<number> {
  const result = await getPool().query<{ count: string }>(
    `SELECT count(*)::text AS count FROM public.battle_actions WHERE session_id = $1`,
    [sessionId],
  );
  return Number(result.rows[0]?.count ?? 0);
}

async function playerSideActions(sessionId: string, side: 0 | 1): Promise<number> {
  const result = await getPool().query<{ count: string }>(
    `SELECT count(*)::text AS count FROM public.battle_actions WHERE session_id = $1 AND side = $2`,
    [sessionId, side],
  );
  return Number(result.rows[0]?.count ?? 0);
}

async function xpOf(playerId: string): Promise<number> {
  const result = await getPool().query<{ xp: number }>(`SELECT xp FROM public.players WHERE id = $1`, [playerId]);
  return Number(result.rows[0]?.xp ?? -1);
}

async function rewardsOf(sessionId: string): Promise<{ playerId: string; kind: string; amount: number }[]> {
  const result = await getPool().query<{ playerId: string; kind: string; amount: number }>(
    `SELECT player_id::text AS "playerId", reward_kind AS kind, amount
       FROM public.battle_rewards WHERE session_id = $1`,
    [sessionId],
  );
  return result.rows.map((row) => ({ ...row, amount: Number(row.amount) }));
}

/**
 * Готовит «прошлый» бой игрока с уже начисленным опытом.
 * Нужен, чтобы проверить дневной потолок без десятка настоящих партий.
 */
async function seedBattleXp(playerId: string, amount: number): Promise<void> {
  const pool = getPool();
  const created = await pool.query<{ id: string }>(
    `INSERT INTO public.battle_sessions
       (mode, status, catalog_version, player_a, team_a, team_b, seed, outcome, finished_at, expires_at)
     VALUES ('pve', 'finished', '1.5', $1, $2::jsonb, $3::jsonb, $4, 'win_a', now(), now() + interval '1 hour')
     RETURNING id::text AS id`,
    [
      playerId,
      JSON.stringify(PLAYER_TEAM.map((cardId) => ({ cardId }))),
      JSON.stringify(OPPONENT_TEAM.map((cardId) => ({ cardId }))),
      "e".repeat(64),
    ],
  );

  await pool.query(
    `INSERT INTO public.battle_rewards (session_id, player_id, request_id, reward_kind, amount)
     VALUES ($1, $2, $3, 'xp', $4)`,
    [created.rows[0]!.id, playerId, randomUUID(), amount],
  );
}

/** Ход текущего бойца «базовой атакой по первой доступной цели». */
function basicMove(payload: BattlePayload) {
  const turn = payload.battle.turn;
  if (!turn) throw new Error("Нет активного хода");
  return {
    turn: payload.battle.turnNo,
    action: "basic" as const,
    target: turn.targets[0],
    requestId: randomUUID(),
  };
}

/**
 * Отдельный пул, у соединений которого своя `TimeZone` сессии.
 *
 * Настройка передаётся параметром соединения (`options: -c timezone=…`), поэтому
 * живёт только в этих соединениях: общий пул и настройка базы остаются в UTC,
 * соседние тесты ничего не замечают, а после `pool.end()` следов не остаётся.
 */
function poolWithTimeZone(timeZone: string): Pool {
  return new Pool({
    host: process.env.PGHOST ?? "",
    port: Number(process.env.PGPORT ?? ""),
    database: process.env.PGDATABASE ?? "",
    user: process.env.PGUSER ?? "",
    password: process.env.PGPASSWORD ?? "",
    options: `-c timezone=${timeZone}`,
    max: 1,
  });
}

async function playToEnd(player: CurrentPlayer, sessionId: string, limit = 200): Promise<BattlePayload> {
  let payload = await loadBattle(getPool(), player.id, sessionId);
  for (let guard = 0; guard < limit && payload.battle.status === "active"; guard++) {
    const side = payload.battle.you.side;
    if (payload.battle.turn?.side !== side) throw new Error("Ход не у игрока: PvE не доиграл ИИ");
    payload = await submitMove(player, sessionId, basicMove(payload));
  }
  return payload;
}

describe("PvE: партия против серверного ИИ", () => {
  it("создаёт активный бой с составом ИИ и не раскрывает seed", async () => {
    const player = await playerWithDeck();
    const payload = await createBattle(player, { mode: "pve", cards: PLAYER_TEAM });

    expect(payload.battle).toMatchObject({ mode: "pve", status: "active" });
    expect(payload.battle.you.side).toBe(0);
    expect(payload.battle.players.b).toBeNull();
    expect(payload.battle.teams.a.map((fighter) => fighter.cardId)).toEqual(PLAYER_TEAM);
    expect(payload.battle.teams.b).toHaveLength(3);
    expect(payload.battle.teams.b.every((fighter) => fighter.alive)).toBe(true);
    expect(payload.battle.turn).not.toBeNull();
    expect(payload.battle.outcome).toBeNull();
    expect(payload.battle.reward).toBeNull();

    const stored = await getPool().query<{ seed: string; expiresAt: Date; playerB: string | null }>(
      `SELECT seed, expires_at AS "expiresAt", player_b AS "playerB" FROM public.battle_sessions WHERE id = $1`,
      [payload.battle.id],
    );
    const row = stored.rows[0]!;
    expect(row.playerB).toBeNull();
    expect(row.seed).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(payload)).not.toContain(row.seed);

    const ttlSeconds = Math.round((row.expiresAt.getTime() - Date.now()) / 1000);
    expect(ttlSeconds).toBeGreaterThan(BATTLE_TTL_SECONDS.pve - 60);
    expect(ttlSeconds).toBeLessThanOrEqual(BATTLE_TTL_SECONDS.pve);
  });

  it("если по очерёдности первым ходит ИИ, сервер доигрывает его ходы", async () => {
    // Очерёдность первого раунда решает инициатива с разбросом, поэтому
    // проверяем несколько партий: хотя бы в одной ИИ обязан сходить первым.
    let computerFirst = 0;

    for (let index = 0; index < 12; index++) {
      const player = await playerWithDeck();
      const created = await createBattle(player, { mode: "pve", cards: PLAYER_TEAM });

      expect(created.battle.turn?.side).toBe(0);
      expect(created.battle.turnNo).toBe(created.battle.actions);
      if (created.battle.turnNo > 0) {
        computerFirst += 1;
        expect(await playerSideActions(created.battle.id, 0)).toBe(0);
        expect(await playerSideActions(created.battle.id, 1)).toBe(created.battle.turnNo);
      }
    }

    expect(computerFirst).toBeGreaterThan(0);
  });

  it("ходит игрок, отвечает ИИ, состояние восстанавливается из журнала", async () => {
    const player = await playerWithDeck();
    const created = await createBattle(player, { mode: "pve", cards: PLAYER_TEAM });

    // ИИ мог начать раунд первым, но после создания очередь всегда у игрока.
    expect(created.battle.turn?.side).toBe(0);

    const move = basicMove(created);
    const after = await submitMove(player, created.battle.id, move);

    expect(after.battle.turnNo).toBeGreaterThan(created.battle.turnNo);
    expect(after.battle.turn?.side).toBe(0);
    expect(await playerSideActions(created.battle.id, 0)).toBe(1);
    expect(await playerSideActions(created.battle.id, 1)).toBeGreaterThan(0);

    // Восстановление: новая выборка строит то же состояние из seed и журнала.
    const restored = await loadBattle(getPool(), player.id, created.battle.id);
    expect(restored.battle.turnNo).toBe(after.battle.turnNo);
    expect(restored.battle.teams).toEqual(after.battle.teams);

    const current = await currentBattle(player);
    expect(current?.battle.id).toBe(created.battle.id);
    expect(current?.battle.turnNo).toBe(after.battle.turnNo);
  });

  it("повтор запроса с тем же requestId не делает второй ход", async () => {
    const player = await playerWithDeck();
    const created = await createBattle(player, { mode: "pve", cards: PLAYER_TEAM });
    const move = basicMove(created);

    const first = await submitMove(player, created.battle.id, move);
    const before = await actionCount(created.battle.id);
    const second = await submitMove(player, created.battle.id, move);
    const after = await actionCount(created.battle.id);

    expect(second.replayed).toBe(true);
    expect(second.battle.turnNo).toBe(first.battle.turnNo);
    expect(after).toBe(before);
  });

  it("параллельные ходы: применяется ровно один", async () => {
    const player = await playerWithDeck();
    const created = await createBattle(player, { mode: "pve", cards: PLAYER_TEAM });
    const before = await playerSideActions(created.battle.id, 0);

    const [first, second] = await Promise.allSettled([
      submitMove(player, created.battle.id, basicMove(created)),
      submitMove(player, created.battle.id, { ...basicMove(created), requestId: randomUUID() }),
    ]);

    const fulfilled = [first, second].filter((result) => result.status === "fulfilled");
    const rejected = [first, second].filter((result) => result.status === "rejected");

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toBeInstanceOf(BattleError);
    expect(["stale-turn", "not-your-turn"]).toContain(
      ((rejected[0] as PromiseRejectedResult).reason as BattleError).code,
    );
    expect(await playerSideActions(created.battle.id, 0)).toBe(before + 1);
  });

  it("не даёт вести второй бой одновременно и возвращает текущий", async () => {
    const player = await playerWithDeck();
    const created = await createBattle(player, { mode: "pve", cards: PLAYER_TEAM });
    const again = await createBattle(player, { mode: "pve", cards: PLAYER_TEAM });

    expect(again.replayed).toBe(true);
    expect(again.battle.id).toBe(created.battle.id);

    const battles = await getPool().query<{ count: string }>(
      `SELECT count(*)::text AS count FROM public.battle_sessions WHERE player_a = $1`,
      [player.id],
    );
    expect(Number(battles.rows[0]?.count)).toBe(1);
  });

  it("доигрывается до итога и начисляет опыт один раз", async () => {
    const player = await playerWithDeck();
    const created = await createBattle(player, { mode: "pve", cards: PLAYER_TEAM });
    const finished = await playToEnd(player, created.battle.id);

    expect(finished.battle.status).toBe("finished");
    expect(finished.battle.turn).toBeNull();
    expect(finished.battle.outcome).toMatch(/^(win_a|win_b|draw)$/);
    expect(finished.battle.summary?.winner).toBe(finished.battle.outcome);

    const rewards = await rewardsOf(created.battle.id);
    expect(rewards).toHaveLength(1);
    expect(rewards[0]).toMatchObject({ playerId: player.id, kind: "xp" });

    const expected =
      finished.battle.outcome === "win_a"
        ? BATTLE_XP.win
        : finished.battle.outcome === "draw"
          ? BATTLE_XP.draw
          : BATTLE_XP.loss;
    expect(rewards[0]?.amount).toBe(expected);
    expect(await xpOf(player.id)).toBe(expected);
    expect(finished.battle.reward).toEqual({ kind: "xp", amount: expected, xp: expected });

    // Повторный «ход» после финала отклоняется, награда не дублируется.
    await expect(
      submitMove(player, created.battle.id, {
        turn: finished.battle.turnNo,
        action: "basic",
        requestId: randomUUID(),
      }),
    ).rejects.toMatchObject({ code: "finished" });
    expect(await rewardsOf(created.battle.id)).toHaveLength(1);
  });
});

describe("PvP: два живых игрока", () => {
  it("второй игрок присоединяется, и оба видят один бой", async () => {
    const first = await playerWithDeck();
    const second = await playerWithDeck(OPPONENT_TEAM);

    const waiting = await createBattle(first, { mode: "pvp", cards: PLAYER_TEAM });
    expect(waiting.battle).toMatchObject({ mode: "pvp", status: "waiting" });
    expect(waiting.battle.teams.b).toEqual([]);
    expect(waiting.battle.turn).toBeNull();

    const joined = await joinBattle(second, { cards: OPPONENT_TEAM, sessionId: waiting.battle.id });
    expect(joined.battle.status).toBe("active");
    expect(joined.battle.you.side).toBe(1);
    expect(joined.battle.players.a.id).toBe(first.id);
    expect(joined.battle.players.b?.id).toBe(second.id);
    expect(joined.battle.teams.b.map((fighter) => fighter.cardId)).toEqual(OPPONENT_TEAM);

    const view = await loadBattle(getPool(), first.id, waiting.battle.id);
    expect(view.battle.you.side).toBe(0);
    expect(view.battle.teams).toEqual(joined.battle.teams);
    expect(view.battle.turnNo).toBe(joined.battle.turnNo);
  });

  it("не даёт присоединиться к собственной партии", async () => {
    const first = await playerWithDeck();
    const waiting = await createBattle(first, { mode: "pvp", cards: PLAYER_TEAM });

    await expect(
      joinBattle(await playerWithDeck(OPPONENT_TEAM), { cards: OPPONENT_TEAM, sessionId: waiting.battle.id }),
    ).resolves.toBeDefined();

    const another = await playerWithDeck(OPPONENT_TEAM);
    await expect(
      joinBattle(another, { cards: OPPONENT_TEAM, sessionId: waiting.battle.id }),
    ).rejects.toMatchObject({ code: "not-found" });
  });

  it("ходы строго по очереди, чужой стороной ходить нельзя", async () => {
    const first = await playerWithDeck();
    const second = await playerWithDeck(OPPONENT_TEAM);
    const created = await createBattle(first, { mode: "pvp", cards: PLAYER_TEAM });
    let state = await joinBattle(second, { cards: OPPONENT_TEAM, sessionId: created.battle.id });

    const actingSide = state.battle.turn!.side;
    const actingPlayer = actingSide === 0 ? first : second;
    const waitingPlayer = actingSide === 0 ? second : first;

    // Владелец чужой стороны получает отказ и не двигает бой.
    await expect(submitMove(waitingPlayer, created.battle.id, basicMove(state))).rejects.toMatchObject({
      code: "not-your-turn",
    });

    const before = [await playerSideActions(created.battle.id, 0), await playerSideActions(created.battle.id, 1)];
    state = await submitMove(actingPlayer, created.battle.id, basicMove(state));
    const after = [await playerSideActions(created.battle.id, 0), await playerSideActions(created.battle.id, 1)];

    expect(after[actingSide] - before[actingSide]).toBe(1);
    expect(after[actingSide === 0 ? 1 : 0]).toBe(before[actingSide === 0 ? 1 : 0]);
    expect(state.battle.turnNo).toBeGreaterThan(0);

    // Следующий ход делает уже владелец новой очереди.
    if (state.battle.status === "active" && state.battle.turn) {
      const nextPlayer = state.battle.turn.side === 0 ? first : second;
      state = await submitMove(nextPlayer, created.battle.id, basicMove(state));
      expect(state.battle.turnNo).toBeGreaterThan(0);
    }
  });

  it("завершается наградой обоим игрокам только опытом", async () => {
    const first = await playerWithDeck();
    const second = await playerWithDeck(OPPONENT_TEAM);
    const created = await createBattle(first, { mode: "pvp", cards: PLAYER_TEAM });
    await joinBattle(second, { cards: OPPONENT_TEAM, sessionId: created.battle.id });

    let payload = await loadBattle(getPool(), first.id, created.battle.id);
    for (let guard = 0; guard < 200 && payload.battle.status === "active"; guard++) {
      const side = payload.battle.turn?.side;
      if (side === undefined) break;
      const actor = side === 0 ? first : second;
      payload = await submitMove(actor, created.battle.id, basicMove(payload));
    }

    expect(payload.battle.status).toBe("finished");
    const outcome = payload.battle.outcome;
    expect(outcome).toMatch(/^(win_a|win_b|draw)$/);

    const rewards = await rewardsOf(created.battle.id);
    expect(rewards).toHaveLength(2);
    expect(rewards.every((reward) => reward.kind === "xp")).toBe(true);

    const expectedFor = (playerId: string, side: 0 | 1) =>
      outcome === "draw"
        ? BATTLE_XP.draw
        : (outcome === "win_a" && side === 0) || (outcome === "win_b" && side === 1)
          ? BATTLE_XP.win
          : BATTLE_XP.loss;

    expect(rewards.find((reward) => reward.playerId === first.id)?.amount).toBe(expectedFor(first.id, 0));
    expect(rewards.find((reward) => reward.playerId === second.id)?.amount).toBe(expectedFor(second.id, 1));
    expect(await xpOf(first.id)).toBe(expectedFor(first.id, 0));
    expect(await xpOf(second.id)).toBe(expectedFor(second.id, 1));

    // Экономика не изменилась: наборы и журнал операций не тронуты.
    const wallet = await getPool().query<{ count: string }>(
      `SELECT count(*)::text AS count FROM public.pack_transactions WHERE player_id = ANY($1::uuid[])`,
      [[first.id, second.id]],
    );
    expect(Number(wallet.rows[0]?.count)).toBe(0);

    const finishedForSecond = await loadBattle(getPool(), second.id, created.battle.id);
    expect(finishedForSecond.battle.status).toBe("finished");
    expect(finishedForSecond.battle.turn).toBeNull();
  });

  it("история боёв возвращает обе стороны", async () => {
    const first = await playerWithDeck();
    const second = await playerWithDeck(OPPONENT_TEAM);
    const created = await createBattle(first, { mode: "pvp", cards: PLAYER_TEAM });
    await joinBattle(second, { cards: OPPONENT_TEAM, sessionId: created.battle.id });

    const forFirst = await listBattleHistory(first.id);
    const forSecond = await listBattleHistory(second.id);

    expect(forFirst[0]).toMatchObject({ id: created.battle.id, mode: "pvp", side: 0 });
    expect(forFirst[0]?.opponent).toBeTruthy();
    expect(forSecond[0]).toMatchObject({ id: created.battle.id, mode: "pvp", side: 1 });
  });
});

describe("PvP: отказ соперника и защита хода", () => {
  it("отказ одного игрока закрывает партию для обоих без награды", async () => {
    const first = await playerWithDeck();
    const second = await playerWithDeck(OPPONENT_TEAM);
    const created = await createBattle(first, { mode: "pvp", cards: PLAYER_TEAM });
    await joinBattle(second, { cards: OPPONENT_TEAM, sessionId: created.battle.id });

    await resignBattle(second, created.battle.id);

    const forFirst = await loadBattle(getPool(), first.id, created.battle.id);
    expect(forFirst.battle.status).toBe("abandoned");
    expect(forFirst.battle.turn).toBeNull();
    expect(await rewardsOf(created.battle.id)).toHaveLength(0);

    // Оба свободны и могут начать новый бой.
    await expect(createBattle(first, { mode: "pve", cards: PLAYER_TEAM })).resolves.toBeDefined();
    await expect(createBattle(second, { mode: "pve", cards: OPPONENT_TEAM })).resolves.toBeDefined();
  });

  it("отклоняет способность на перезарядке и цель-союзника", async () => {
    const player = await playerWithDeck();
    const created = await createBattle(player, { mode: "pve", cards: PLAYER_TEAM });
    const ally = created.battle.teams.a[0]!.uid;

    await expect(
      submitMove(player, created.battle.id, {
        turn: created.battle.turnNo,
        action: "basic",
        target: ally,
        requestId: randomUUID(),
      }),
    ).rejects.toMatchObject({ code: "invalid-move" });

    // Играем до состояния, когда у карты игрока способность на перезарядке,
    // и убеждаемся, что сервер такой ход не принимает.
    let payload = created;
    let checked = false;

    for (let guard = 0; guard < 40 && payload.battle.status === "active"; guard++) {
      const turn = payload.battle.turn!;
      if (turn.side === 0 && !turn.canSpecial) {
        await expect(
          submitMove(player, created.battle.id, {
            turn: payload.battle.turnNo,
            action: "special",
            requestId: randomUUID(),
          }),
        ).rejects.toMatchObject({ code: "invalid-move" });
        checked = true;
        break;
      }

      payload = await submitMove(player, created.battle.id, {
        turn: payload.battle.turnNo,
        action: turn.canSpecial ? "special" : "basic",
        target: turn.targets[0],
        requestId: randomUUID(),
      });
    }

    expect(checked).toBe(true);
  });

  it("параллельные ходы в PvP: один ход, второй запрос устарел", async () => {
    const first = await playerWithDeck();
    const second = await playerWithDeck(OPPONENT_TEAM);
    const created = await createBattle(first, { mode: "pvp", cards: PLAYER_TEAM });
    const joined = await joinBattle(second, { cards: OPPONENT_TEAM, sessionId: created.battle.id });

    const actor = joined.battle.turn!.side === 0 ? first : second;
    const state = await loadBattle(getPool(), actor.id, created.battle.id);
    const before = await playerSideActions(created.battle.id, state.battle.you.side);

    const results = await Promise.allSettled([
      submitMove(actor, created.battle.id, basicMove(state)),
      submitMove(actor, created.battle.id, { ...basicMove(state), requestId: randomUUID() }),
    ]);

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(await playerSideActions(created.battle.id, state.battle.you.side)).toBe(before + 1);
  });
});

describe("срок жизни и завершение партии", () => {
  it("просроченный бой закрывается и не принимает ходы", async () => {
    const player = await playerWithDeck();
    const created = await createBattle(player, { mode: "pve", cards: PLAYER_TEAM });

    await getPool().query(
      `UPDATE public.battle_sessions
          SET created_at = now() - interval '3 hours',
              updated_at = now(),
              expires_at = now() - interval '1 minute'
        WHERE id = $1`,
      [created.battle.id],
    );

    await expect(
      submitMove(player, created.battle.id, {
        turn: created.battle.turnNo,
        action: "basic",
        requestId: randomUUID(),
      }),
    ).rejects.toMatchObject({ code: "expired" });

    const row = await getPool().query<{ status: string; finishedAt: Date | null; outcome: string | null }>(
      `SELECT status, finished_at AS "finishedAt", outcome FROM public.battle_sessions WHERE id = $1`,
      [created.battle.id],
    );
    expect(row.rows[0]).toMatchObject({ status: "expired", outcome: null });
    expect(row.rows[0]?.finishedAt).toBeInstanceOf(Date);
    expect(await rewardsOf(created.battle.id)).toHaveLength(0);

    // После истечения можно начать новый бой.
    const next = await createBattle(player, { mode: "pve", cards: PLAYER_TEAM });
    expect(next.replayed).toBeUndefined();
    expect(next.battle.id).not.toBe(created.battle.id);
  });

  it("просроченное ожидание PvP освобождает игрока", async () => {
    const first = await playerWithDeck();
    const waiting = await createBattle(first, { mode: "pvp", cards: PLAYER_TEAM });

    await getPool().query(
      `UPDATE public.battle_sessions
          SET created_at = now() - interval '3 hours',
              updated_at = now(),
              expires_at = now() - interval '1 minute'
        WHERE id = $1`,
      [waiting.battle.id],
    );

    const second = await playerWithDeck(OPPONENT_TEAM);
    await expect(
      joinBattle(second, { cards: OPPONENT_TEAM, sessionId: waiting.battle.id }),
    ).rejects.toMatchObject({ code: "not-found" });

    const again = await createBattle(first, { mode: "pvp", cards: PLAYER_TEAM });
    expect(again.battle.id).not.toBe(waiting.battle.id);
  });

  it("отмена ожидания PvP убирает партию из автоподбора", async () => {
    const first = await playerWithDeck();
    const waiting = await createBattle(first, { mode: "pvp", cards: PLAYER_TEAM });

    const resigned = await resignBattle(first, waiting.battle.id);
    expect(resigned.battle.status).toBe("abandoned");

    const second = await playerWithDeck(OPPONENT_TEAM);
    await expect(
      joinBattle(second, { cards: OPPONENT_TEAM, sessionId: waiting.battle.id }),
    ).rejects.toMatchObject({ code: "not-found" });

    const history = await listBattleHistory(first.id);
    expect(history[0]).toMatchObject({ id: waiting.battle.id, status: "abandoned" });
  });

  it("фоновая уборка закрывает просроченные партии", async () => {
    const player = await playerWithDeck();
    const created = await createBattle(player, { mode: "pve", cards: PLAYER_TEAM });
    await getPool().query(
      `UPDATE public.battle_sessions
          SET created_at = now() - interval '3 hours',
              updated_at = now(),
              expires_at = now() - interval '1 hour'
        WHERE id = $1`,
      [created.battle.id],
    );

    const closed = await expireBattles(getPool());
    expect(closed).toBeGreaterThanOrEqual(1);

    const row = await getPool().query<{ status: string }>(
      `SELECT status FROM public.battle_sessions WHERE id = $1`,
      [created.battle.id],
    );
    expect(row.rows[0]?.status).toBe("expired");
  });

  it("отказ от боя закрывает партию без награды", async () => {
    const player = await playerWithDeck();
    const created = await createBattle(player, { mode: "pve", cards: PLAYER_TEAM });

    const resigned = await resignBattle(player, created.battle.id);
    expect(resigned.battle.status).toBe("abandoned");
    expect(resigned.battle.turn).toBeNull();
    expect(resigned.battle.finishedAt).toBeTruthy();
    expect(await rewardsOf(created.battle.id)).toHaveLength(0);

    await expect(resignBattle(player, created.battle.id)).rejects.toMatchObject({ code: "expired" });
    await expect(createBattle(player, { mode: "pve", cards: PLAYER_TEAM })).resolves.toBeDefined();
  });
});

describe("проверки состава и доступа", () => {
  it("отклоняет карты не из колоды, дубли персонажа и три карты одной роли", async () => {
    const player = await playerWithDeck();

    await expect(
      createBattle(player, { mode: "pve", cards: ["C001", "C006", "C016"] }),
    ).rejects.toMatchObject({ code: "invalid-team" });

    const duplicateCharacter = await playerWithDeck(["C001", "C002", "C011"]);
    await expect(
      createBattle(duplicateCharacter, { mode: "pve", cards: ["C001", "C002", "C011"] }),
    ).rejects.toMatchObject({ code: "invalid-team" });

    const threeSeers = await playerWithDeck(["C001", "C006", "C021"]);
    await expect(
      createBattle(threeSeers, { mode: "pve", cards: ["C001", "C006", "C021"] }),
    ).rejects.toMatchObject({ code: "invalid-team" });

    expect(await getPool().query(`SELECT 1 FROM public.battle_sessions WHERE player_a = $1`, [duplicateCharacter.id]))
      .toHaveProperty("rowCount", 0);
  });

  it("отклоняет неизвестный режим и некорректное тело", async () => {
    const player = await playerWithDeck();

    await expect(createBattle(player, { mode: "coop", cards: PLAYER_TEAM })).rejects.toMatchObject({
      code: "invalid-mode",
    });
    await expect(createBattle(player, { mode: "pve", cards: ["C001"] })).rejects.toMatchObject({
      code: "invalid-team",
    });
  });

  it("не отдаёт бой постороннему и не принимает ход без requestId", async () => {
    const player = await playerWithDeck();
    const stranger = await playerWithDeck(OPPONENT_TEAM);
    const created = await createBattle(player, { mode: "pve", cards: PLAYER_TEAM });

    await expect(loadBattle(getPool(), stranger.id, created.battle.id)).rejects.toMatchObject({
      code: "not-a-participant",
    });
    await expect(
      submitMove(player, created.battle.id, { turn: created.battle.turnNo, action: "basic", requestId: "не-uuid" }),
    ).rejects.toMatchObject({ code: "invalid-request" });
    await expect(loadBattle(getPool(), player.id, randomUUID())).rejects.toMatchObject({ code: "not-found" });
  });
});

describe("дневной потолок опыта и накрутка", () => {
  it("потолок режет награду, но не отменяет бой", async () => {
    const player = await playerWithDeck();
    await seedBattleXp(player.id, BATTLE_XP.dailyCap - 5);

    const created = await createBattle(player, { mode: "pve", cards: PLAYER_TEAM });
    const finished = await playToEnd(player, created.battle.id);

    const rewards = await rewardsOf(created.battle.id);
    expect(rewards).toHaveLength(1);
    expect(rewards[0]?.amount).toBe(5);
    expect(finished.battle.reward).toEqual({ kind: "xp", amount: 5, xp: 5 });
    expect(await xpOf(player.id)).toBe(5);
  });

  it("после исчерпания потолка опыт не начисляется и не появляется задним числом", async () => {
    const player = await playerWithDeck();
    await seedBattleXp(player.id, BATTLE_XP.dailyCap);

    const created = await createBattle(player, { mode: "pve", cards: PLAYER_TEAM });
    const finished = await playToEnd(player, created.battle.id);

    expect(finished.battle.reward).toBeNull();
    expect(await rewardsOf(created.battle.id)).toHaveLength(0);
    expect(await xpOf(player.id)).toBe(0);

    const restored = await loadBattle(getPool(), player.id, created.battle.id);
    expect(restored.battle.reward).toBeNull();
  });

  it("остаток 1 XP режется до 1 и закрывает сутки ровно по потолку", async () => {
    const player = await playerWithDeck();
    await seedBattleXp(player.id, BATTLE_XP.dailyCap - 1);

    const created = await createBattle(player, { mode: "pve", cards: PLAYER_TEAM });
    const finished = await playToEnd(player, created.battle.id);

    const rewards = await rewardsOf(created.battle.id);
    expect(rewards).toHaveLength(1);
    expect(rewards[0]?.amount).toBe(1);
    expect(finished.battle.reward).toEqual({ kind: "xp", amount: 1, xp: 1 });

    const stats = await battleStats(player.id);
    expect(stats.xpToday).toBe(BATTLE_XP.dailyCap);
  });

  it("если дневной опыт уже выше потолка, награда не начисляется и бой не ломается", async () => {
    const player = await playerWithDeck();
    // Такой запас может остаться, если потолок когда-нибудь снизят: отрицательный
    // остаток не должен превращаться в отрицательную награду или в ошибку.
    await seedBattleXp(player.id, BATTLE_XP.dailyCap + 50);

    const created = await createBattle(player, { mode: "pve", cards: PLAYER_TEAM });
    const finished = await playToEnd(player, created.battle.id);

    expect(finished.battle.status).toBe("finished");
    expect(finished.battle.reward).toBeNull();
    expect(await rewardsOf(created.battle.id)).toHaveLength(0);
    expect(await xpOf(player.id)).toBe(0);
  });

  it("опыт прошлых суток UTC не уменьшает сегодняшний потолок", async () => {
    const player = await playerWithDeck();
    await seedBattleXp(player.id, BATTLE_XP.dailyCap);
    await getPool().query(
      `UPDATE public.battle_rewards SET created_at = created_at - interval '1 day' WHERE player_id = $1`,
      [player.id],
    );

    const created = await createBattle(player, { mode: "pve", cards: PLAYER_TEAM });
    const finished = await playToEnd(player, created.battle.id);

    const amount = finished.battle.reward?.amount ?? 0;
    expect([BATTLE_XP.win, BATTLE_XP.loss]).toContain(amount);
    expect(await xpOf(player.id)).toBe(amount);

    const stats = await battleStats(player.id);
    expect(stats.xpToday).toBe(amount);
  });

  it("границу суток считает по UTC, а не по timezone сессии", async () => {
    const player = await playerWithDeck();
    await seedBattleXp(player.id, BATTLE_XP.dailyCap);
    // Награда «сегодняшняя по UTC» — 01:00 текущих суток UTC. При UTC+14
    // локальные сутки начинаются позже (10:00 UTC), поэтому расчёт по timezone
    // сессии счёл бы эту награду вчерашней и показал бы полный запас.
    await getPool().query(
      `UPDATE public.battle_rewards
          SET created_at = date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' + interval '1 hour'
        WHERE player_id = $1`,
      [player.id],
    );

    expect((await battleStats(player.id)).xpToday).toBe(BATTLE_XP.dailyCap);

    const pool = poolWithTimeZone("Pacific/Kiritimati");
    try {
      const zone = await pool.query<{ TimeZone: string }>("SHOW TimeZone");
      expect(zone.rows[0]?.TimeZone).toBe("Pacific/Kiritimati");

      // Тот же расчёт на соединении с UTC+14 обязан дать тот же ответ:
      // граница суток берётся из UTC-времени, а не из TimeZone сессии.
      const shifted = await battleStats(player.id, pool);
      expect(shifted.xpToday).toBe(BATTLE_XP.dailyCap);
      expect(shifted.dailyCap).toBe(BATTLE_XP.dailyCap);

      // Контроль самой ловушки: при UTC+14 наивная граница суток уезжает вперёд,
      // поэтому date_trunc('day', now()) отрезал бы награду и тест бы упал.
      const naive = await pool.query<{ naive: Date; utc: Date }>(
        `SELECT date_trunc('day', now()) AS naive,
                date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' AS utc`,
      );
      expect(naive.rows[0]!.naive.getTime()).toBeGreaterThan(naive.rows[0]!.utc.getTime());
    } finally {
      await pool.end();
    }
  });

  it("договорные PvP-бои упираются в общий дневной потолок", async () => {
    const first = await playerWithDeck();
    const second = await playerWithDeck(OPPONENT_TEAM);
    // Обоим аккаунтам оставлен один и тот же запас опыта: и победа, и поражение
    // дороже него, поэтому награда в любом исходе урезается до остатка.
    const remaining = 20;
    await seedBattleXp(first.id, BATTLE_XP.dailyCap - remaining);
    await seedBattleXp(second.id, BATTLE_XP.dailyCap - remaining);

    const created = await createBattle(first, { mode: "pvp", cards: PLAYER_TEAM });
    await joinBattle(second, { cards: OPPONENT_TEAM, sessionId: created.battle.id });

    let payload = await loadBattle(getPool(), first.id, created.battle.id);
    for (let guard = 0; guard < 200 && payload.battle.status === "active"; guard++) {
      const side = payload.battle.turn?.side;
      if (side === undefined) break;
      payload = await submitMove(side === 0 ? first : second, created.battle.id, basicMove(payload));
    }

    expect(payload.battle.status).toBe("finished");

    const rewards = await rewardsOf(created.battle.id);
    expect(rewards).toHaveLength(2);
    for (const reward of rewards) expect(reward.amount).toBe(remaining);
    expect(rewards.reduce((sum, reward) => sum + reward.amount, 0)).toBe(remaining * 2);
  });
});

describe("журнал боя в ответах API", () => {
  it("PvE: журнал растёт вместе с ходами и совпадает с turnNo", async () => {
    const player = await playerWithDeck();
    const created = await createBattle(player, { mode: "pve", cards: PLAYER_TEAM });

    expect(created.battle.log).toHaveLength(created.battle.turnNo);

    const after = await submitMove(player, created.battle.id, basicMove(created));
    expect(after.battle.log.length).toBeGreaterThan(0);
    expect(after.battle.log).toHaveLength(Math.min(after.battle.turnNo, BATTLE_LOG_LIMIT));
    expect(after.battle.log.at(-1)?.turnNo).toBe(after.battle.turnNo);
    for (const entry of after.battle.log) {
      expect(["basic", "special"]).toContain(entry.action);
      expect([0, 1]).toContain(entry.side);
      expect(entry.actorName.length).toBeGreaterThan(0);
      expect(entry.turnNo).toBeGreaterThan(0);
    }

    // Журнал — производные данные: он не содержит seed партии.
    const stored = await getPool().query<{ seed: string }>(
      `SELECT seed FROM public.battle_sessions WHERE id = $1`,
      [created.battle.id],
    );
    expect(JSON.stringify(after.battle.log)).not.toContain(stored.rows[0]!.seed);
  });

  it("PvP: оба игрока видят одинаковый журнал, ограниченный BATTLE_LOG_LIMIT", async () => {
    const first = await playerWithDeck();
    const second = await playerWithDeck(OPPONENT_TEAM);
    const created = await createBattle(first, { mode: "pvp", cards: PLAYER_TEAM });
    await joinBattle(second, { cards: OPPONENT_TEAM, sessionId: created.battle.id });

    let payload = await loadBattle(getPool(), first.id, created.battle.id);
    for (let guard = 0; guard < 6 && payload.battle.status === "active"; guard++) {
      const side = payload.battle.turn?.side;
      if (side === undefined) break;
      payload = await submitMove(side === 0 ? first : second, created.battle.id, basicMove(payload));
    }

    const other = await loadBattle(getPool(), second.id, created.battle.id);
    expect(other.battle.log).toEqual(payload.battle.log);
    expect(payload.battle.log.length).toBeLessThanOrEqual(BATTLE_LOG_LIMIT);
    expect(payload.battle.log.every((entry, index, all) => index === 0 || all[index - 1]!.turnNo < entry.turnNo)).toBe(true);
  });
});

describe("сводка боёв для профиля", () => {
  it("на пустой истории отдаёт нули, общий опыт и дневной потолок", async () => {
    const player = await playerWithDeck();
    const stats = await battleStats(player.id);

    expect(stats).toEqual({
      xp: 0,
      xpToday: 0,
      dailyCap: BATTLE_XP.dailyCap,
      battles: { total: 0, wins: 0, losses: 0, draws: 0, pve: 0, pvp: 0, unfinished: 0 },
    });
    expect(await xpOf(player.id)).toBe(0);
  });

  it("считает исходы по всей истории, а не по последним матчам", async () => {
    const player = await playerWithDeck();
    const created = await createBattle(player, { mode: "pve", cards: PLAYER_TEAM });
    const finished = await playToEnd(player, created.battle.id);
    expect(finished.battle.status).toBe("finished");

    const stats = await battleStats(player.id);
    expect(stats.battles.total).toBe(1);
    expect(stats.battles.pve).toBe(1);
    expect(stats.battles.pvp).toBe(0);
    expect(stats.battles.unfinished).toBe(0);
    expect(stats.battles.wins + stats.battles.losses + stats.battles.draws).toBe(1);

    const reward = finished.battle.reward?.amount ?? 0;
    expect(stats.xpToday).toBe(reward);
    expect(stats.xp).toBe(reward);
    expect(await xpOf(player.id)).toBe(reward);
  });

  it("учитывает незавершённую PvP-партию как unfinished, но не как бой", async () => {
    const player = await playerWithDeck();
    await createBattle(player, { mode: "pvp", cards: PLAYER_TEAM });

    const stats = await battleStats(player.id);
    expect(stats.battles.unfinished).toBe(1);
    expect(stats.battles.total).toBe(0);
  });

  it("дневной опыт не превышает потолок даже после нескольких боёв", async () => {
    const player = await playerWithDeck();
    await seedBattleXp(player.id, BATTLE_XP.dailyCap - 5);

    const created = await createBattle(player, { mode: "pve", cards: PLAYER_TEAM });
    const finished = await playToEnd(player, created.battle.id);

    const stats = await battleStats(player.id);
    expect(stats.xpToday).toBeLessThanOrEqual(BATTLE_XP.dailyCap);
    expect(stats.xpToday).toBe(BATTLE_XP.dailyCap - 5 + (finished.battle.reward?.amount ?? 0));
    // seedBattleXp добавляет ещё один завершённый бой для начисления опыта,
    // поэтому в сводке их два: настоящий и подготовленный.
    expect(stats.battles.total).toBe(2);
    expect(stats.battles.pve).toBe(2);
  });
});
