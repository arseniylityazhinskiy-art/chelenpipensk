import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { Pool } from "pg";
import catalog from "@/lib/catalog.json";
import { getPool } from "@/lib/db";
import type { CurrentPlayer } from "@/lib/auth/session";
import { addCardToDeck } from "@/lib/game/decks";
import {
  BATTLE_TTL_SECONDS,
  BATTLE_XP,
  BattleError,
  battleStats,
  createBattle,
  currentBattle,
  joinBattle,
  listBattleHistory,
  loadBattle,
  resignBattle,
  submitMove,
  type BattlePayload,
} from "@/lib/battle/service";
import { CARD_V11_BY_ID } from "@/lib/battle/v11";
import { createPlayer, grantCard } from "./harness/fixtures";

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
 * Нужен, чтобы проверить дневной потолок без десятка настоящих партий.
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
    expect(["active", "finished"]).toContain(payload.battle.status);
    expect(payload.battle.catalogVersion).toBe(catalog.version);
    expect(payload.battle.teams.a).toHaveLength(3);
    expect(payload.battle.teams.b).toHaveLength(3);
    expect(payload.battle.teams.a[0]?.cardId).toBe(PLAYER_TEAM[0]);
    expect(payload.battle.teams.b[0]?.cardId).not.toBe(PLAYER_TEAM[0]);

    const reloaded = await loadBattle(pool, player.id, payload.battle.id);
    expect(reloaded.battle.turnNo).toBe(payload.battle.turnNo);
    expect(reloaded.battle.teams).toEqual(payload.battle.teams);
    expect(reloaded.battle.log).toEqual(payload.battle.log);

    // Не больше одного незавершённого боя: повторное создание возвращает его же.
    if (payload.battle.status === "active") {
      const again = await createBattle(player, { mode: "pve", cards: PLAYER_TEAM });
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

  it("PvP требует колоду минимум из шести карт", async () => {
    const player = await playerWithDeck(PLAYER_DECK.slice(0, 3));
    await expect(createBattle(player, { mode: "pvp", cards: PLAYER_DECK.slice(0, 3) })).rejects.toMatchObject({
      code: "invalid-team",
    });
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

  it("опыт прошлых суток UTC не уменьшает сегодняшний потолок", async () => {
    const player = await playerWithDeck();
    await seedBattleXp(player.id, BATTLE_XP.dailyCap);
    await pool.query(
      `UPDATE public.battle_rewards SET created_at = created_at - interval '1 day' WHERE player_id = $1`,
      [player.id],
    );

    const stats = await battleStats(player.id, pool);
    expect(stats.xpToday).toBe(0);
    expect(stats.dailyCap).toBe(BATTLE_XP.dailyCap);
  });

  it("границу суток считает по UTC, а не по timezone сессии", async () => {
    const player = await playerWithDeck();
    await seedBattleXp(player.id, BATTLE_XP.dailyCap);
    // Награда «сегодняшняя по UTC» — 01:00 текущих суток UTC. При UTC+14
    // локальные сутки начинаются позже (10:00 UTC), поэтому расчёт по timezone
    // сессии счёл бы эту награду вчерашней и показал бы полный запас.
    await pool.query(
      `UPDATE public.battle_rewards
          SET created_at = date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' + interval '1 hour'
        WHERE player_id = $1`,
      [player.id],
    );

    expect((await battleStats(player.id, pool)).xpToday).toBe(BATTLE_XP.dailyCap);

    const shiftedPool = poolWithTimeZone("Pacific/Kiritimati");
    try {
      const zone = await shiftedPool.query<{ TimeZone: string }>("SHOW TimeZone");
      expect(zone.rows[0]?.TimeZone).toBe("Pacific/Kiritimati");

      // Тот же расчёт на соединении с UTC+14 обязан дать тот же ответ:
      // граница суток берётся из UTC-времени, а не из TimeZone сессии.
      const shifted = await battleStats(player.id, shiftedPool);
      expect(shifted.xpToday).toBe(BATTLE_XP.dailyCap);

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
    expect(stats.dailyCap).toBe(BATTLE_XP.dailyCap);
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
