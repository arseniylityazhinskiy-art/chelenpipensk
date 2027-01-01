import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { getGameProfile, openPackForPlayer } from "@/lib/game/packs";
import { choosePackCard } from "@/lib/game/pack-reward";
import { Pool } from "pg";
import catalog from "@/lib/catalog.json";
import { getPool } from "@/lib/db";
import type { CurrentPlayer } from "@/lib/auth/session";
import { craftCard } from "@/lib/game/craft";
import { addCardToDeck, removeCardFromDeck } from "@/lib/game/decks";
import {
  BATTLE_TTL_SECONDS,
  BattleError,
  battleStats,
  createBattle,
  currentBattle,
  joinBattle,
  invitationStatus,
  listBattleHistory,
  loadBattle,
  resignBattle,
  submitMove,
  type BattlePayload,
} from "@/lib/battle/service";
import { CARD_V11_BY_ID, createBattle as engineBattle, applyAction, chooseAiAction } from "@/lib/battle/v11";
import { createPlayer, grantCard, getPackCount } from "./harness/fixtures";

/**
 * Серверная служба боёв v1.1 на реальном PostgreSQL.
 *
 * Проверяются оба режима, журнал и replay, несколько действий за ход,
 * идемпотентность, ОД/КД и завершение. Каждый тест создаёт своих игроков.
 */

const pool = getPool();

function selectableCards(count: number, offset = 0): string[] {
  const seen = new Set<string>();
  const cards: string[] = [];
  for (const card of catalog.cards) {
    if (!CARD_V11_BY_ID[card.id]) continue;
    if (card.rarity !== "common") continue;
    if (seen.has(card.characterId)) continue;
    seen.add(card.characterId);
    cards.push(card.id);
    if (cards.length >= count + offset) break;
  }
  return cards.slice(offset, offset + count);
}

const PLAYER_DECK = selectableCards(6);
const PLAYER_TEAM = PLAYER_DECK.slice(0, 3);
const OPPONENT_DECK = selectableCards(6, 6);
const OPPONENT_TEAM = OPPONENT_DECK.slice(0, 3);

async function playerWithDeck(cards: string[] = PLAYER_DECK): Promise<CurrentPlayer> {
  const player = await createPlayer(pool);
  for (const cardId of cards) {
    await grantCard(pool, player.id, cardId);
    await addCardToDeck(player.id, cardId, pool);
  }
  return player;
}

function turnOf(payload: BattlePayload) {
  const turn = payload.battle.turn;
  if (!turn) throw new Error("Нет активного хода");
  return turn;
}

function firstEnemyTarget(payload: BattlePayload): string {
  const turn = turnOf(payload);
  const target = turn.targets.enemy[0];
  if (!target) throw new Error("Нет цели");
  return target;
}

/**
 * Готовит «прошлый» бой игрока с уже начисленным опытом.
 * Нужен, чтобы проверить статистику дня без десятка настоящих партий.
 */
async function seedBattleXp(playerId: string, amount: number): Promise<void> {
  const created = await pool.query<{ id: string }>(
    `INSERT INTO public.battle_sessions
       (mode, status, catalog_version, player_a, team_a, team_b, seed, outcome, finished_at, expires_at)
     VALUES ('pve', 'finished', $1, $2, $3::jsonb, $4::jsonb, $5, 'win_a', now(), now() + interval '1 hour')
     RETURNING id::text AS id`,
    [
      catalog.version,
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

function actionCount(sessionId: string): Promise<number> {
  return pool
    .query<{ count: string }>(`SELECT count(*)::text AS count FROM public.battle_actions WHERE session_id = $1`, [sessionId])
    .then((result) => Number(result.rows[0]?.count ?? 0));
}

describe("боевая служба v1.1", () => {
  it("создаёт PvE-бой, отдаёт шесть бойцов и тот же бой после перезагрузки", async () => {
    const player = await playerWithDeck();
    const payload = await createBattle(player, { mode: "pve", cards: PLAYER_TEAM });

    expect(payload.battle.mode).toBe("pve");
    expect(payload.battle.clock).toBeUndefined();
    expect(["active", "finished"]).toContain(payload.battle.status);
    expect(payload.battle.catalogVersion).toBe(catalog.version);
    expect(payload.battle.teams.a).toHaveLength(3);
    expect(payload.battle.teams.b).toHaveLength(3);
    expect(payload.battle.teams.a[0]?.cardId).toBe(PLAYER_TEAM[0]);
    expect(payload.battle.teams.b[0]?.cardId).not.toBe(PLAYER_TEAM[0]);

    const reloaded = await loadBattle(pool, player.id, payload.battle.id);
    expect(reloaded.computerSteps).toBeUndefined();
    expect(payload.computerSteps?.length ?? 0).toBe(payload.battle.turnNo);
    expect(reloaded.battle.turnNo).toBe(payload.battle.turnNo);
    expect(reloaded.battle.teams).toEqual(payload.battle.teams);
    expect(reloaded.battle.log).toEqual(payload.battle.log);

    // Не больше одного незавершённого боя: повторное создание возвращает его же.
    if (payload.battle.status === "active") {
      const again = await createBattle(player, { mode: "pve", cards: PLAYER_TEAM });
      expect(again.computerSteps).toBeUndefined();
      expect(again.replayed).toBe(true);
      expect(again.battle.id).toBe(payload.battle.id);
    }
  });

  it("принимает несколько действий одного бойца за ход и пишет журнал", async () => {
    const player = await playerWithDeck();
    let payload = await createBattle(player, { mode: "pve", cards: PLAYER_TEAM });
    if (payload.battle.status === "finished") return;

    const turn = turnOf(payload);
    const actor = turn.actorUid;
    const target = firstEnemyTarget(payload);
    const before = await actionCount(payload.battle.id);

    payload = await submitMove(
      player,
      payload.battle.id,
      {
        turn: payload.battle.turnNo,
        action: { kind: "attack", target },
        requestId: crypto.randomUUID(),
      },
      pool,
    );

    const after = await actionCount(payload.battle.id);
    expect(after).toBeGreaterThan(before);

    // Второе действие в том же ходу (если ОД остались и ход всё ещё наш).
    const next = payload.battle.turn;
    if (next && next.actorUid === actor && next.od > 0 && payload.battle.status === "active") {
      const second = await submitMove(
        player,
        payload.battle.id,
        {
          turn: payload.battle.turnNo,
          action: { kind: next.od >= 1 ? "defend" : "pass" },
          requestId: crypto.randomUUID(),
        },
        pool,
      );
      expect(second.battle.turnNo).toBeGreaterThan(payload.battle.turnNo);
    }
  });

  it("не принимает устаревший номер хода и повторяет идемпотентно", async () => {
    const player = await playerWithDeck();
    const created = await createBattle(player, { mode: "pve", cards: PLAYER_TEAM });
    if (created.battle.status === "finished") return;

    const requestId = crypto.randomUUID();
    const target = firstEnemyTarget(created);
    const first = await submitMove(
      player,
      created.battle.id,
      { turn: created.battle.turnNo, action: { kind: "attack", target }, requestId },
      pool,
    );

    // Повтор того же запроса возвращает состояние, а не второй ход.
    const repeated = await submitMove(
      player,
      created.battle.id,
      { turn: created.battle.turnNo, action: { kind: "attack", target }, requestId },
      pool,
    );
    expect(repeated.replayed).toBe(true);
    expect(repeated.battle.turnNo).toBe(first.battle.turnNo);

    await expect(
      submitMove(
        player,
        created.battle.id,
        { turn: created.battle.turnNo - 1, action: { kind: "attack", target }, requestId: crypto.randomUUID() },
        pool,
      ),
    ).rejects.toBeInstanceOf(BattleError);
  });

  it("PvP: вызов ждёт соперника, второй игрок присоединяется, ход делает только владелец очереди", async () => {
    const host = await playerWithDeck();
    const guest = await playerWithDeck(OPPONENT_DECK);

    const waiting = await createBattle(host, { mode: "pvp", cards: PLAYER_TEAM });
    expect(waiting.battle.status).toBe("waiting");
    expect(waiting.battle.teams.b).toHaveLength(0);

    await expect(
      submitMove(
        host,
        waiting.battle.id,
        { turn: waiting.battle.turnNo, action: { kind: "pass" }, requestId: crypto.randomUUID() },
        pool,
      ),
    ).rejects.toMatchObject({ code: "not-started" });

    const joined = await joinBattle(guest, { cards: OPPONENT_TEAM, sessionId: waiting.battle.id }, pool);
    expect(joined.computerSteps).toBeUndefined();
    expect(joined.battle.status).toBe("active");
    expect(joined.battle.teams.b.map((fighter) => fighter.cardId)).toEqual(OPPONENT_TEAM);

    const hostView = await loadBattle(pool, host.id, waiting.battle.id);
    const turn = turnOf(hostView);
    const waitingSide = turn.side === 0 ? host : guest;
    const other = waitingSide.id === host.id ? guest : host;
    const target = turn.targets.enemy[0] as string;

    await expect(
      submitMove(
        other,
        waiting.battle.id,
        { turn: hostView.battle.turnNo, action: { kind: "attack", target }, requestId: crypto.randomUUID() },
        pool,
      ),
    ).rejects.toMatchObject({ code: "not-your-turn" });

    const moved = await submitMove(
      waitingSide,
      waiting.battle.id,
      { turn: hostView.battle.turnNo, action: { kind: "attack", target }, requestId: crypto.randomUUID() },
      pool,
    );
    expect(moved.battle.turnNo).toBeGreaterThanOrEqual(hostView.battle.turnNo);
    // Ход не обязан переходить сопернику: в v1.1 у бойца два ОД, поэтому после
    // первого действия тот же актор может ходить снова. Меняется либо актор,
    // либо сторона, либо остаток ОД.
    if (moved.battle.status === "active" && moved.battle.turn) {
      const after = moved.battle.turn;
      expect(after.actorUid !== turn.actorUid || after.side !== turn.side || after.od < turn.od).toBe(true);
    }
  });

  it.each(["pve","pvp"] as const)("three owned cards without decks: %s", async mode => {
    const player = await createPlayer(pool);
    for (const id of PLAYER_TEAM) await grantCard(pool, player.id, id);
    const created = await createBattle(player, { mode, cards: PLAYER_TEAM });
    expect(created.battle.teams.a.map(c => c.cardId)).toEqual(PLAYER_TEAM);
    if (mode === "pvp") {
      const guest = await createPlayer(pool);
      for (const id of OPPONENT_TEAM) await grantCard(pool, guest.id, id);
      const joined = await joinBattle(guest, { cards: OPPONENT_TEAM });
      expect(joined.battle.id).toBe(created.battle.id);
    }
    expect((await pool.query("SELECT id FROM player_decks WHERE player_id=$1",[player.id])).rowCount).toBe(0);
  });

  it("checks caps against owned IDs even without a saved deck", async () => {
    const player = await createPlayer(pool);
    for (const ids of [["C005","C010","C011"],["C004","C009","C014"],["C001","C002","C003"]]) {
      for (const id of ids) await grantCard(pool, player.id, id);
      for (const mode of ["pve","pvp"] as const)
        await expect(createBattle(player,{mode,cards:ids})).rejects.toMatchObject({code:"invalid-team"});
      await expect(joinBattle(player,{cards:ids})).rejects.toMatchObject({code:"invalid-team"});
    }
  });

  it("отклоняет чужой состав, неверную цель и завершает бой сдачей", async () => {
    const player = await playerWithDeck();
    await expect(createBattle(player, { mode: "pve", cards: ["C001", "C002", "C003"] })).rejects.toMatchObject({
      code: "invalid-team",
    });

    const created = await createBattle(player, { mode: "pve", cards: PLAYER_TEAM });
    if (created.battle.status === "finished") return;

    await expect(
      submitMove(
        player,
        created.battle.id,
        {
          turn: created.battle.turnNo,
          action: { kind: "attack", target: "1-2" },
          requestId: crypto.randomUUID(),
        },
        pool,
      ),
    ).resolves.toBeDefined();

    const resigned = await resignBattle(player, created.battle.id, pool);
    expect(resigned.battle.status).toBe("abandoned");
    await expect(
      submitMove(
        player,
        created.battle.id,
        { turn: resigned.battle.turnNo, action: { kind: "pass" }, requestId: crypto.randomUUID() },
        pool,
      ),
    ).rejects.toMatchObject({ code: "finished" });
  });

  it("опыт прошлых суток UTC не входит в статистику дня", async () => {
    const player = await playerWithDeck();
    await seedBattleXp(player.id, 300);
    await pool.query(
      `UPDATE public.battle_rewards SET created_at = created_at - interval '1 day' WHERE player_id = $1`,
      [player.id],
    );

    const stats = await battleStats(player.id, pool);
    expect(stats.xpToday).toBe(0);
    expect(stats).not.toHaveProperty("dailyCap");
  });

  it("границу суток считает по UTC, а не по timezone сессии", async () => {
    const player = await playerWithDeck();
    await seedBattleXp(player.id, 300);
    // Награда «сегодняшняя по UTC» — 01:00 текущих суток UTC. При UTC+14
    // локальные сутки начинаются позже (10:00 UTC), поэтому расчёт по timezone
    // сессии счёл бы эту награду вчерашней и показал бы полный запас.
    await pool.query(
      `UPDATE public.battle_rewards
          SET created_at = date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' + interval '1 hour'
        WHERE player_id = $1`,
      [player.id],
    );

    expect((await battleStats(player.id, pool)).xpToday).toBe(300);

    const shiftedPool = poolWithTimeZone("Pacific/Kiritimati");
    try {
      const zone = await shiftedPool.query<{ TimeZone: string }>("SHOW TimeZone");
      expect(zone.rows[0]?.TimeZone).toBe("Pacific/Kiritimati");

      // Тот же расчёт на соединении с UTC+14 обязан дать тот же ответ:
      // граница суток берётся из UTC-времени, а не из TimeZone сессии.
      const shifted = await battleStats(player.id, shiftedPool);
      expect(shifted.xpToday).toBe(300);

      // Контроль самой ловушки: при UTC+14 наивная граница суток не совпадает
      // с UTC-полночью, поэтому date_trunc('day', now()) отрезал бы награду
      // и тест бы упал.
      const naive = await shiftedPool.query<{ naive: Date; utc: Date }>(
        `SELECT date_trunc('day', now()) AS naive,
                date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' AS utc`,
      );
      expect(naive.rows[0]!.naive.getTime()).not.toBe(naive.rows[0]!.utc.getTime());
    } finally {
      await shiftedPool.end();
    }
  });

  it("ведёт историю и статистику без изменения экономики", async () => {
    const player = await playerWithDeck();
    const created = await createBattle(player, { mode: "pve", cards: PLAYER_TEAM });
    if (created.battle.status === "active") await resignBattle(player, created.battle.id, pool);

    const history = await listBattleHistory(player.id, pool);
    expect(history.some((entry) => entry.id === created.battle.id)).toBe(true);

    const stats = await battleStats(player.id, pool);
    expect(stats).not.toHaveProperty("dailyCap");
    expect(stats.battles.total).toBeGreaterThanOrEqual(0);

    const current = await currentBattle(player);
    expect(current === null || current.battle.id !== undefined).toBe(true);
    expect(BATTLE_TTL_SECONDS.pvpWaiting).toBe(600);
  });
});

it("C065: сохраняет пару, воспроизводит один раз и отвергает подмену при повторе", async () => {
  const player = await createPlayer(pool);
  const team = (...ids: string[]) => JSON.stringify(ids.map(cardId => ({ cardId })));
  const created = await pool.query<{ id: string }>(
    `INSERT INTO public.battle_sessions
       (mode, status, catalog_version, player_a, team_a, team_b, seed, expires_at)
     VALUES ('pve', 'active', $1, $2, $3::jsonb, $4::jsonb, $5, now() + interval '1 hour')
     RETURNING id::text AS id`,
    [catalog.version, player.id, team("C065", "C005", "C006"), team("C012", "C031", "C011"), "e".repeat(64)],
  );
  const id = created.rows[0]!.id;
  const action = { kind: "ability", target: "1-2", allyTarget: "0-1" };
  const input = { turn: 0, requestId: randomUUID(), action };
  const send = (change: Partial<typeof action>) =>
    submitMove(player, id, { ...input, action: { ...action, ...change } }, pool);
  await expect(send({ allyTarget: "1-2", target: "0-1" })).rejects.toMatchObject({ code: "invalid-move" });
  const result = await send({});
  expect(result.battle.teams.a[1]?.effects).toContainEqual({ id: "spdup", value: 2, turns: 2 });
  expect(result.battle.teams.b[2]?.effects).toContainEqual({ id: "slow", value: 2, turns: 2 });
  expect((await send({})).replayed).toBe(true);
  for (const change of [{ allyTarget: "0-0" }, { target: "1-0" }]) {
    await expect(send(change)).rejects.toMatchObject({ code: "invalid-request" });
  }
  const rows = await pool.query("SELECT decision FROM public.battle_actions WHERE session_id = $1 AND side = 0", [id]);
  expect(rows.rows).toEqual([{ decision: { uid: "0-0", action } }]);
  expect((await loadBattle(pool, player.id, id)).battle.log).toEqual(result.battle.log);
});

it("PvP: два параллельных чтения после 64,7 с фиксируют один таймаут", async () => {
  const a = await playerWithDeck();
  const b = await playerWithDeck(OPPONENT_DECK);
  const { battle: { id } } = await createBattle(a, { mode: "pvp", cards: PLAYER_TEAM });
  await joinBattle(b, { cards: OPPONENT_TEAM, sessionId: id }, pool);
  const clock = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 64_700);
  try {
    const views = await Promise.all([a, b].map(p => loadBattle(pool, p.id, id)));
    expect(views.map(v => v.battle.turnNo)).toEqual([1, 1]);
  } finally {
    clock.mockRestore();
  }
});

async function timedDuel() {
  const players = [await playerWithDeck(), await playerWithDeck(OPPONENT_DECK)] as const;
  const waiting = await createBattle(players[0], { mode: "pvp", cards: PLAYER_TEAM });
  const id = waiting.battle.id;
  const joined = await joinBattle(players[1], { cards: OPPONENT_TEAM, sessionId: id }, pool);
  const move = (view: BattlePayload, action: unknown) => submitMove(players[turnOf(view).side], id,
    { turn: view.battle.turnNo, action, requestId: randomUUID() }, pool);
  return { players, id, joined, move };
}

it("PvP: частичное действие не продлевает ход, ровно на границе поздний pass не применяется", async () => {
  const { players, id, joined, move } = await timedDuel();
  const deadline = joined.battle.clock!.deadline;
  const side = turnOf(joined).side;
  const clock = vi.spyOn(Date, "now").mockReturnValue(deadline - 1);
  try {
    await expect(move(joined, { kind: "timeout" })).rejects.toMatchObject({ code: "invalid-request" });
    await expect(move(joined, { kind: "pass", clock: { timeout: true } })).rejects.toMatchObject({ code: "invalid-request" });
    const partial = await move(joined, { kind: "attack", target: firstEnemyTarget(joined) });
    expect(partial.battle.clock!.deadline).toBe(deadline);
    clock.mockReturnValue(deadline);
    await expect(move(partial, { kind: "pass" })).rejects.toMatchObject({ code: "stale-turn" });
    const fresh = await loadBattle(pool, players[side].id, id);
    expect(fresh.battle.turnNo).toBe(2);
    expect(fresh.battle.clock!.deadline).toBe(deadline + 60000);
    expect(fresh.battle.clock!.streak[side]).toBe(1);
    expect(fresh.battle.log.some(e => e.note === "timeout")).toBe(true);
  } finally {
    clock.mockRestore();
  }
});

it.each([true, false])("PvP: серия сбрасывается только завершением своего хода (pass=%s)", async pass => {
  const { players, id, joined, move } = await timedDuel();
  const side = turnOf(joined).side;
  const now = joined.battle.clock!.deadline;
  const clock = vi.spyOn(Date, "now").mockReturnValue(now);
  try {
    let view = await loadBattle(pool, players[side].id, id);
    for (let i = 0; i < 6 && turnOf(view).side !== side; i++) view = await move(view, { kind: "pass" });
    expect(turnOf(view).side).toBe(side);
    expect(view.battle.clock!.streak[side]).toBe(1);
    clock.mockReturnValue(now + 1000);
    if (!pass) {
      view = await move(view, { kind: "attack", target: firstEnemyTarget(view) });
      expect(view.battle.clock!.streak[side]).toBe(1);
    }
    view = await move(view, pass ? { kind: "pass" } : { kind: "attack", target: firstEnemyTarget(view) });
    expect(view.battle.clock!.streak[side]).toBe(0);
    expect(view.battle.clock!.deadline).toBe(now + 61000);
  } finally {
    clock.mockRestore();
  }
});

it.each([0, 291, 300])("PvP: бездействие обоих, третья просрочка и однократная награда при %i XP", async spent => {
  const { players, id, joined } = await timedDuel();
  const packs = await Promise.all(players.map(p => getPackCount(pool, p.id)));
  if (spent) for (const player of players) await seedBattleXp(player.id, spent);
  const clock = vi.spyOn(Date, "now").mockReturnValue(joined.battle.clock!.deadline + 360000);
  try {
    const views = await Promise.all(players.map(p => loadBattle(pool, p.id, id)));
    const battle = views[0]!.battle;
    expect(await Promise.all(players.map(p => getPackCount(pool, p.id)))).toEqual(packs);
    expect(battle.summary?.endedBy).toBe("timeout");
    expect(views.map(v => v.battle.packReward)).toEqual([0, 0]);
    expect(battle.turn).toBeNull();
    expect(battle.clock).toBeUndefined();
    const rows = (await pool.query("SELECT side, decision FROM battle_actions WHERE session_id=$1 ORDER BY turn_no", [id])).rows;
    expect(rows.length).toBeLessThanOrEqual(5);
    const counts = [0, 0];
    for (const row of rows) {
      counts[row.side]++;
      expect(row.decision.clock.streak).toEqual(counts);
      expect(row.decision.clock.timeout).toBe(true);
    }
    const loser = rows.at(-1).side;
    expect(counts[loser]).toBe(3);
    expect(battle.outcome).toBe(loser === 0 ? "win_b" : "win_a");
    expect(views[loser]!.battle.reward).toBeNull();
    const winner = players[1 - loser]!;
    const replay = await loadBattle(pool, winner.id, id);
    expect(replay.battle.log).toEqual(battle.log);
    expect(replay.battle.reward?.amount ?? 0).toBe(30);
    expect((await listBattleHistory(winner.id, pool)).find(e => e.id === id)?.summary?.endedBy).toBe("timeout");
    expect((await pool.query("SELECT * FROM battle_rewards WHERE session_id=$1", [id])).rowCount).toBe(1);
  } finally {
    clock.mockRestore();
  }
});

it("PvP: старый журнал без таймера восстанавливается, общий TTL не даёт наград", async () => {
  const { players, id, joined, move } = await timedDuel();
  const partial = await move(joined, { kind: "attack", target: firstEnemyTarget(joined) });
  await pool.query("UPDATE battle_actions SET decision = decision - 'clock' WHERE session_id=$1", [id]);
  const reload = await loadBattle(pool, players[0].id, id);
  expect(reload.battle.log).toEqual(partial.battle.log);
  expect(reload.battle.clock?.streak).toEqual([0, 0]);
  const clock = vi.spyOn(Date, "now").mockReturnValue(Date.parse(reload.battle.expiresAt));
  try {
    const expired = await loadBattle(pool, players[1].id, id);
    expect(expired.battle.status).toBe("expired");
    expect(expired.battle.clock).toBeUndefined();
    expect(expired.battle.turnNo).toBe(1);
    expect(expired.battle.reward).toBeNull();
  } finally {
    clock.mockRestore();
  }
});

async function legacyDuel(partial: boolean) {
  const duel = await timedDuel();
  const { joined, move, id } = duel;
  const before = partial ? await move(joined, { kind: "attack", target: firstEnemyTarget(joined) }) : joined;
  await pool.query("UPDATE battle_actions SET decision = decision - 'clock' WHERE session_id=$1", [id]);
  await pool.query(`UPDATE battle_sessions SET team_b = team_b #- '{0,pvpFirstDeadline}',
    created_at = now() - interval '80 minutes', updated_at = now() - interval '47 minutes'
    WHERE id=$1`, [id]);
  return { ...duel, before };
}

it.each([false, true])("PvP: старому бою даётся одна новая минута при конкурентном открытии (частичный ход=%s)", async partial => {
  const { players, id, before } = await legacyDuel(partial);
  const now = Date.now();
  const clock = vi.spyOn(Date, "now").mockReturnValue(now);
  try {
    const views = await Promise.all(players.map(p => loadBattle(pool, p.id, id)));
    for (const { battle } of views) {
      expect(battle.status).toBe("active");
      expect(battle.clock).toEqual({ deadline: now + 60000, serverNow: now, streak: [0, 0] });
      expect(battle.expiresAt).toBe(before.battle.expiresAt);
      expect(battle.turn).toEqual(before.battle.turn);
      expect(battle.log).toEqual(before.battle.log);
      expect(battle.turnNo).toBe(before.battle.turnNo);
    }
    clock.mockReturnValue(now + 59999);
    expect((await loadBattle(pool, players[0].id, id)).battle.clock?.deadline).toBe(now + 60000);
    clock.mockReturnValue(now + 60000);
    const next = await loadBattle(pool, players[1].id, id);
    expect(next.battle.turnNo).toBe(before.battle.turnNo + 1);
    expect(next.battle.clock?.streak[turnOf(before).side]).toBe(1);
  } finally {
    clock.mockRestore();
  }
});

it("PvP: первый отклонённый ход участника тоже фиксирует активацию", async () => {
  const { players, id, before } = await legacyDuel(false);
  const now = Date.now();
  const clock = vi.spyOn(Date, "now").mockReturnValue(now);
  try {
    const other = players[turnOf(before).side === 0 ? 1 : 0];
    await expect(submitMove(other, id, { turn: 0, action: { kind: "pass" }, requestId: randomUUID() }, pool))
      .rejects.toMatchObject({ code: "not-your-turn" });
    clock.mockReturnValue(now + 30000);
    expect((await loadBattle(pool, other.id, id)).battle.clock?.deadline).toBe(now + 60000);
  } finally {
    clock.mockRestore();
  }
});

it.each([false, true])("PvP: истёкший TTL исключает активацию (сдача=%s)", async resign => {
  const { players, id, before } = await legacyDuel(true);
  const clock = vi.spyOn(Date, "now").mockReturnValue(Date.parse(before.battle.expiresAt));
  try {
    if (resign) await expect(resignBattle(players[1], id, pool)).rejects.toMatchObject({ code: "expired" });
    const { battle } = await loadBattle(pool, players[0].id, id);
    expect(battle.status).toBe("expired");
    expect(battle.clock).toBeUndefined();
    expect(battle.log).toEqual(before.battle.log);
    expect(battle.reward).toBeNull();
    const row = await pool.query("SELECT team_b #>> '{0,pvpFirstDeadline}' AS marker FROM battle_sessions WHERE id=$1", [id]);
    expect(row.rows[0].marker).toBeNull();
  } finally {
    clock.mockRestore();
  }
});

describe("обычные наборы за победы", () => {
  async function fixture(a: CurrentPlayer, b?: CurrentPlayer) {
    const team = (...ids: string[]) => JSON.stringify(ids.map(cardId => ({ cardId })));
    const { rows } = await pool.query<{ id: string }>(
      `INSERT INTO public.battle_sessions
         (mode,status,catalog_version,player_a,player_b,team_a,team_b,seed,expires_at)
       VALUES ($1,'active',$2,$3,$4,$5,$6,$7,now()+interval '1 hour') RETURNING id`,
      [b ? "pvp" : "pve", catalog.version, a.id, b?.id ?? null,
        team("C005","C010","C015"), b ? team("C005","C010","C015") : team("C001","C006","C011"), "e".repeat(64)],
    );
    return rows[0]!.id;
  }

  async function play(id: string, players: CurrentPlayer[], attacker: number, race = false) {
    let { battle } = await loadBattle(pool, players[0].id, id);
    for (let i = 0; battle.turn && i < 200; i++) {
      const turn = battle.turn;
      const input = { turn: battle.turnNo, requestId: randomUUID(),
        action: turn.side === attacker && turn.canAttack
          ? { kind: "attack", target: turn.targets.enemy[0] } : { kind: "pass" } };
      const send = () => submitMove(players[turn.side], id, input, pool);
      const enemies = turn.side ? battle.teams.a : battle.teams.b;
      const actor = (turn.side ? battle.teams.b : battle.teams.a).find(f => f.uid === turn.actorUid)!;
      const alive = enemies.filter(f => f.alive);
      const lethal = race && input.action.kind === "attack" && alive.length === 1 && alive[0].hp <= actor.atk;
      const [results, opened] = await Promise.all([
        Promise.allSettled(race ? [send(), send()] : [send()]),
        lethal ? openPackForPlayer(players[turn.side].id, id, pool) : null,
      ]);
      // Порядок захвата блокировки не определён.
      const [first, second] = results.sort((a,b) => Number(a.status === "rejected") - Number(b.status === "rejected"));
      if (first.status === "rejected") throw first.reason;
      battle = first.value.battle;
      if (second && battle.status === "finished") {
        expect(opened).toMatchObject({ replayed: false });
        expect(second).toMatchObject({ status: "rejected", reason: { code: "finished" } });
      }
    }
    expect(battle.status).toBe("finished");
    return battle;
  }

  it("credits a milestone in the finishing transaction, with stable replay", async () => {
    const a = await createPlayer(pool);
    await pool.query("UPDATE players SET xp=699 WHERE id=$1",[a.id]);
    const id = await fixture(a);
    await play(id, [a], 0);
    for (let i=0;i<2;i++) {
      expect((await loadBattle(pool,a.id,id)).battle.reward).toMatchObject({
        xp:729,amount:30,levelUp:{level:5,packs:3}
      });
      expect(await getPackCount(pool,a.id)).toBe(27);
    }
    expect((await battleStats(a.id,pool)).levelPacks).toBe(6);
  });

  it("PvE: два выигрыша сверх 300 XP, старый бой без выдачи, старт один раз", async () => {
    const a = await createPlayer(pool);
    await seedBattleXp(a.id, 300);
    expect((await listBattleHistory(a.id, pool))[0].packReward).toBe(0);
    for (const count of [21, 22]) {
      const id = await fixture(a);
      expect(await play(id, [a], 0)).toMatchObject({ outcome: "win_a", packReward: 1 });
      expect((await loadBattle(pool, a.id, id)).battle.packReward).toBe(1);
      expect((await getGameProfile(a, pool)).packCount).toBe(count);
      expect((await battleStats(a.id, pool)).xpToday).toBe(300 + (count-20)*30);
    }
    expect((await listBattleHistory(a.id, pool)).map(b => b.packReward)).toEqual([1, 1, 0]);
  });

  it.each([0, 1])("PvP: одновременные ходы, повтор и открытие, победитель %i", async side => {
    const players = [await createPlayer(pool), await createPlayer(pool)];
    const winner = players[side], loser = players[1-side];
    const id = await fixture(players[0], players[1]);
    expect((await getGameProfile(winner, pool)).packCount).toBe(20);
    await pool.query("UPDATE players SET xp=690 WHERE id=$1",[winner.id]);
    await pool.query("UPDATE players SET xp=95 WHERE id=$1",[loser.id]);
    await seedBattleXp(winner.id, 300);
    await play(id, players, side, true);
    expect((await loadBattle(pool, winner.id, id)).battle.packReward).toBe(2);
    expect((await loadBattle(pool, loser.id, id)).battle.packReward).toBe(0);
    expect((await listBattleHistory(winner.id, pool)).find(b => b.id === id)?.packReward).toBe(2);
    expect(await getPackCount(pool, winner.id)).toBe(27); // 20 - 1 + 2 + 6
    expect(await getPackCount(pool, loser.id)).toBe(21); // starter + level 2
    expect(await battleStats(winner.id,pool)).toMatchObject({xp:720,xpToday:330,levelPacks:6});
    expect(await battleStats(loser.id,pool)).toMatchObject({xp:115,xpToday:20,levelPacks:1});
  });

  it("ничья, отмена вызова и сдача не дают наборов", async () => {
    const a = await playerWithDeck(), b = await createPlayer(pool);
    const waiting = await createBattle(a, { mode: "pvp", cards: PLAYER_TEAM });
    await resignBattle(a, waiting.battle.id, pool);
    await resignBattle(a, await fixture(a, b), pool);
    expect(await play(await fixture(a, b), [a,b], -1)).toMatchObject({ outcome: "draw", packReward: 0 });
    expect((await listBattleHistory(a.id, pool)).map(b => b.packReward)).toEqual([0,0,0]);
    for (const player of [a,b]) expect(await getPackCount(pool, player.id)).toBe(0);
  });

  it("сбой записи журнала откатывает финальный ход, XP и кошелёк", async () => {
    const a = await createPlayer(pool), b = await createPlayer(pool);
    await pool.query("UPDATE players SET xp=99 WHERE id=$1",[a.id]);
    const id = await fixture(a, b);
    await pool.query("INSERT INTO public.pack_transactions (id,player_id,request_id,kind,amount) VALUES ($1,$2,$3,'grant',1)",
      [id,b.id,randomUUID()]);
    await expect(play(id, [a,b], 0)).rejects.toMatchObject({ code: "23505" });
    expect((await loadBattle(pool, a.id, id)).battle.status).toBe("active");
    expect(await getPackCount(pool, a.id)).toBe(0);
    expect(await battleStats(a.id, pool)).toMatchObject({xp:99,xpToday:0,levelPacks:0});
  });

  it("не меняет веса обычного набора", () => {
    const weights: Record<string, number> = {};
    for (let i=0; i<100; i++) {
      const { rarity } = choosePackCard(max => max === 100 ? i : 0);
      weights[rarity] = (weights[rarity] ?? 0) + 1;
    }
    expect(weights).toEqual({common:50, uncommon:25, rare:15, epic:8, legendary:2});
  });
});

describe("приглашения по ссылке", () => {
  const invite = async (host: CurrentPlayer) =>
    (await createBattle(host, { mode: "pvp", cards: PLAYER_TEAM, isPrivate: true })).battle;
  const accept = (player: CurrentPlayer, sessionId: string) =>
    joinBattle(player, { sessionId, cards: PLAYER_TEAM });

  it("не пересекается с публичным подбором и допускает одного получателя", async () => {
    const [a,b,c,d,e] = await Promise.all(Array.from({length:5}, () => playerWithDeck()));
    const {id,isPrivate} = await invite(a);
    expect(isPrivate).toBe(true);
    expect((await invite(a)).id).toBe(id);
    expect(await invitationStatus(a,id)).toBe("own");
    expect(await invitationStatus(b,id)).toBe("open");
    await expect(accept(a,id)).rejects.toMatchObject({code:"in-progress"});
    const publicMatch = await createBattle(d,{mode:"pvp",cards:PLAYER_TEAM});
    expect((await joinBattle(e,{cards:PLAYER_TEAM})).battle.id).toBe(publicMatch.battle.id);
    const results = await Promise.allSettled([accept(b,id),accept(c,id)]);
    expect(results.filter(r=>r.status==="fulfilled")).toHaveLength(1);
    const winner = results[0].status==="fulfilled" ? b : c;
    expect(await invitationStatus(e,id)).toBe("taken");
    const replay = await accept(winner,id);
    expect(replay.replayed).toBe(true);
    expect(replay.battle.id).toBe(id);
    expect(replay.battle.clock).toBeDefined();
    await expect(resignBattle(a,id,pool,true)).rejects.toMatchObject({code:"stale-turn"});
    expect((await currentBattle(a))?.battle.status).toBe("active");
    await resignBattle(a,id);
    await resignBattle(d,publicMatch.battle.id);
  });

  it("отмена и истечение без выдачи наград", async () => {
    const a = await playerWithDeck(), b = await playerWithDeck();
    const first = await invite(a);
    await resignBattle(a,first.id,pool,true);
    expect(await invitationStatus(b,first.id)).toBe("cancelled");
    await expect(accept(b,first.id)).rejects.toMatchObject({code:"not-found"});
    const second = await invite(a);
    await pool.query("UPDATE battle_sessions SET expires_at=now()-interval '1 second',created_at=now()-interval '11 minutes' WHERE id=$1",[second.id]);
    expect(await invitationStatus(b,second.id)).toBe("expired");
    await expect(accept(b,second.id)).rejects.toMatchObject({code:"not-found"});
    expect((await currentBattle(a))?.battle.reward).toBeNull();
  });

  it("проверяет коллекции независимо от старых колод", async () => {
    const a = await playerWithDeck(), b = await playerWithDeck();
    const {id} = await invite(a);
    await expect(joinBattle(b,{sessionId:id,cards:OPPONENT_TEAM})).rejects.toMatchObject({code:"invalid-team"});
    await removeCardFromDeck(a.id,PLAYER_TEAM[0]);
    expect((await accept(b,id)).battle.status).toBe("active");
  });

  it("rejects stale host inventory on invitation", async () => {
    const a = await playerWithDeck(), b = await playerWithDeck();
    const {id} = await invite(a);
    await pool.query("UPDATE player_collection SET quantity=0 WHERE player_id=$1 AND card_id=$2",[a.id,PLAYER_TEAM[0]]);
    await expect(accept(b,id)).rejects.toMatchObject({code:"not-found"});
    expect(await invitationStatus(b,id)).toBe("cancelled");
  });

  it("крафт последней тройки одновременно со вступлением", async () => {
    const a = await playerWithDeck(), b = await playerWithDeck();
    await pool.query("UPDATE player_collection SET quantity=3 WHERE player_id=$1 AND card_id=$2",[a.id,PLAYER_TEAM[0]]);
    const {id} = await invite(a);
    const [trade,join] = await Promise.allSettled([craftCard(a.id,PLAYER_TEAM[0],randomUUID()),accept(b,id)]);
    expect(trade.status).toBe("fulfilled");
    expect(await invitationStatus(b,id)).toBe(join.status==="fulfilled" ? "taken" : "cancelled");
    if(join.status==="fulfilled") await resignBattle(a,id);
    else expect(join.reason).toMatchObject({code:"not-found"});
  });
});

it("PvE: each computer frame matches the engine, including the lethal batch and AoE", async () => {
  const player = await createPlayer(pool);
  const teamA = ["C065", "C006", "C021"], teamB = ["C005", "C070", "C075"];
  const seed = "5".padStart(64, "0");
  const team = (ids: string[]) => JSON.stringify(ids.map(cardId => ({ cardId })));
  const { rows: [{ id }] } = await pool.query(
    `INSERT INTO battle_sessions(mode,status,catalog_version,player_a,team_a,team_b,seed,expires_at)
     VALUES ('pve','active',$1,$2,$3,$4,$5,now()+interval '1 hour') RETURNING id`,
    [catalog.version,player.id,team(teamA),team(teamB),seed]);
  const state = engineBattle({ rules:1, seed, teamA, teamB });
  let version = 0;
  const input = {turn: version, requestId: randomUUID(), action: {kind:"pass" as const}};
  const payload = await submitMove(player,id,input,pool);
  applyAction(state,"0-0",input.action);
  version++;
  const steps = payload.computerSteps!;
  expect(steps[0].turn.actorUid).toBe(steps[1].turn.actorUid);
  expect(steps[4].targets).toEqual(expect.arrayContaining(["1-0","1-1","1-2","0-0"]));
  for (const step of steps) {
    const uid = state.activeUid!;
    expect(step.turnNo).toBe(version++);
    expect(step.turn).toMatchObject({actorUid:uid,od:state.od,side:1});
    for (const f of [...step.teams.a,...step.teams.b]) {
      const original = state.fighters[f.uid];
      expect(f).toMatchObject({hp:original.hp,shield:original.shield,alive:original.alive,effects:original.effects.map(({id,value,turns})=>({id,value,turns}))});
    }
    const action = chooseAiAction(state,uid);
    expect(step.kind).toBe(action.kind);
    applyAction(state,uid,action);
  }
  expect(state.status).toBe("finished");
  expect(payload.battle).toMatchObject({turnNo:version,outcome:"win_b",packReward:0});
  expect(payload.battle.log).toEqual(state.log.slice(-40));
  expect(await actionCount(id)).toBe(version);
  expect(await loadBattle(pool,player.id,id)).toEqual({battle:payload.battle});
  await expect(submitMove(player,id,input,pool)).rejects.toMatchObject({code:"finished"});
  expect(await actionCount(id)).toBe(version);
  expect(JSON.stringify(steps)).not.toContain(seed);
});

it("PvE keeps a pre-update C065 decision and records only new AI decisions after resuming", async () => {
  const player = await createPlayer(pool);
  const seed = "0".repeat(64);
  const teamA = ["C005","C006","C021"], teamB = ["C065","C009","C044"];
  const team = (ids: string[]) => JSON.stringify(ids.map(cardId => ({cardId})));
  const { rows: [{ id }] } = await pool.query(
    `INSERT INTO battle_sessions(mode,status,catalog_version,player_a,team_a,team_b,seed,turn_no,expires_at)
     VALUES ('pve','active',$1,$2,$3,$4,$5,1,now()+interval '1 hour') RETURNING id`,
    [catalog.version,player.id,team(teamA),team(teamB),seed]);
  const uid = "1-0";
  const action = {kind:"ability", allyTarget:"1-1", target:"0-0"} as const;
  await pool.query("INSERT INTO battle_actions(session_id,turn_no,side,request_id,decision) VALUES ($1,1,1,$2,$3)",
    [id, randomUUID(), {uid,action}]);
  const state = engineBattle({rules:1,seed,teamA,teamB});
  expect(chooseAiAction(state,uid)).not.toEqual(action);
  applyAction(state,uid,action);
  const restored = await loadBattle(pool,player.id,id);
  expect(restored.battle.log).toEqual(state.log);
  expect(restored.computerSteps).toBeUndefined();
  const input = {turn:1,action:{kind:"pass" as const},requestId:randomUUID()};
  applyAction(state,state.activeUid!,input.action);
  const next = chooseAiAction(state,state.activeUid!);
  const result = await submitMove(player,id,input,pool);
  expect(result.computerSteps?.[0].turn.actorUid).toBe(state.activeUid);
  const {rows} = await pool.query("SELECT decision FROM battle_actions WHERE session_id=$1 ORDER BY turn_no",[id]);
  expect(rows[0].decision).toEqual({uid,action});
  expect(rows[2].decision.action).toEqual(next);
  expect(await loadBattle(pool,player.id,id)).toEqual({battle:result.battle});
});

it("a craft outside the waiting team cannot cancel a challenge, even with no deck", async () => {
  const host = await createPlayer(pool);
  const guest = await createPlayer(pool);
  for (const id of PLAYER_TEAM) {
    await grantCard(pool, host.id, id);
    await grantCard(pool, guest.id, id);
  }
  await grantCard(pool, host.id, "C016", 3);
  const { battle } = await createBattle(host, { mode: "pvp", cards: PLAYER_TEAM });
  await craftCard(host.id, "C016", randomUUID());
  const joined = await joinBattle(guest, { sessionId: battle.id, cards: PLAYER_TEAM });
  expect(joined.battle.status).toBe("active");
});
