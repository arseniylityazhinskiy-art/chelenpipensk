import { describe, expect, it } from "vitest";
import { getPool } from "@/lib/db";
import { APP_ROLE } from "../../scripts/db/deploy";
import { createPlayer } from "./harness/fixtures";

/**
 * Схема боёв: battle_sessions, battle_actions, battle_rewards.
 *
 * Проверяются ограничения, которые должны отсекать некорректные партии до
 * попадания в серверную логику: режимы PvE/PvP, составы, seed, согласованность
 * статуса и результата, журнал решений, награды только опытом, срок жизни
 * незавершённых боёв и права роли приложения.
 *
 * Каждый тест создаёт собственных игроков: база интеграционного прогона
 * одноразовая и пересоздаётся перед запуском.
 */

const SEED = "0123456789abcdef".repeat(4);
const TEAM_A = [{ cardId: "C001" }, { cardId: "C006" }, { cardId: "C011" }];
const TEAM_B = [{ cardId: "C016" }, { cardId: "C021" }, { cardId: "C026" }];

const INSERT_BATTLE = `
  INSERT INTO public.battle_sessions
    (mode, status, catalog_version, player_a, player_b, team_a, team_b, seed, expires_at)
  VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8, $9::timestamptz)
  RETURNING id`;

type BattleInput = {
  mode?: string;
  status?: string;
  catalogVersion?: string;
  playerA: string;
  playerB?: string | null;
  teamA?: unknown;
  teamB?: unknown | null;
  seed?: string;
  expiresAt?: string;
};

const in24Hours = () => new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
const anHourAgo = () => new Date(Date.now() - 60 * 60 * 1000).toISOString();

async function insertBattle(input: BattleInput): Promise<string> {
  const result = await getPool().query<{ id: string }>(INSERT_BATTLE, [
    input.mode ?? "pve",
    input.status ?? "active",
    input.catalogVersion ?? "1.5",
    input.playerA,
    input.playerB ?? null,
    JSON.stringify(input.teamA ?? TEAM_A),
    input.teamB === null ? null : JSON.stringify(input.teamB ?? TEAM_B),
    input.seed ?? SEED,
    input.expiresAt ?? in24Hours(),
  ]);
  return result.rows[0]!.id;
}

async function joinBattle(battleId: string, playerB: string, teamB: unknown = TEAM_B): Promise<number> {
  const result = await getPool().query(
    `UPDATE public.battle_sessions
        SET player_b = $2, team_b = $3::jsonb, status = 'active', updated_at = now()
      WHERE id = $1 AND status = 'waiting' AND player_b IS NULL`,
    [battleId, playerB, JSON.stringify(teamB)],
  );
  return result.rowCount ?? 0;
}

async function rejection(run: () => Promise<unknown>): Promise<{ code?: string; constraint?: string }> {
  try {
    await run();
  } catch (error) {
    return error as { code?: string; constraint?: string };
  }
  throw new Error("Ожидалась ошибка ограничения, но запрос прошёл.");
}

const newPlayer = () => createPlayer(getPool(), "Battle Schema");

describe("таблица battle_sessions", () => {
  it("хранит PvE-партию с составом ИИ и без второго игрока", async () => {
    const player = await newPlayer();
    const id = await insertBattle({ playerA: player.id });

    const row = await getPool().query<{
      mode: string;
      status: string;
      seed: string;
      turnNo: number;
      teamA: unknown;
      teamB: unknown;
      playerB: string | null;
      outcome: string | null;
      result: unknown;
      finishedAt: Date | null;
      catalogVersion: string;
    }>(
      `SELECT mode, status, seed, turn_no AS "turnNo", team_a AS "teamA", team_b AS "teamB",
              player_b::text AS "playerB", outcome, result, finished_at AS "finishedAt",
              catalog_version AS "catalogVersion"
         FROM public.battle_sessions WHERE id = $1`,
      [id],
    );

    expect(row.rows[0]).toMatchObject({
      mode: "pve",
      status: "active",
      seed: SEED,
      turnNo: 0,
      teamA: TEAM_A,
      teamB: TEAM_B,
      playerB: null,
      outcome: null,
      result: null,
      finishedAt: null,
      catalogVersion: "1.5",
    });
  });

  it("поддерживает PvP: ожидание соперника, затем старт", async () => {
    const first = await newPlayer();
    const second = await newPlayer();

    const id = await insertBattle({ mode: "pvp", status: "waiting", playerA: first.id, teamB: null });
    expect(await joinBattle(id, second.id)).toBe(1);

    const row = await getPool().query<{ mode: string; status: string; playerB: string; teamB: unknown }>(
      `SELECT mode, status, player_b::text AS "playerB", team_b AS "teamB" FROM public.battle_sessions WHERE id = $1`,
      [id],
    );

    expect(row.rows[0]).toMatchObject({ mode: "pvp", status: "active", playerB: second.id, teamB: TEAM_B });
  });

  it("не даёт активировать PvP без второго игрока", async () => {
    const player = await newPlayer();
    const error = await rejection(() =>
      insertBattle({ mode: "pvp", status: "active", playerA: player.id, teamB: null }),
    );

    expect(error).toMatchObject({ code: "23514", constraint: "battle_sessions_pvp_ready_check" });
  });

  it("требует ровно три карты с cardId в составе", async () => {
    const player = await newPlayer();
    const cases: unknown[] = [
      TEAM_A.slice(0, 2),
      [...TEAM_A.slice(0, 2), { name: "без карты" }],
      [...TEAM_A.slice(0, 2), { cardId: 42 }],
      { cards: TEAM_A },
      [],
    ];

    for (const teamA of cases) {
      const error = await rejection(() => insertBattle({ playerA: player.id, teamA }));
      expect(error, JSON.stringify(teamA)).toMatchObject({
        code: "23514",
        constraint: "battle_sessions_team_a_shape_check",
      });
    }

    const invalidOpponent = await rejection(() => insertBattle({ playerA: player.id, teamB: TEAM_B.slice(0, 1) }));
    expect(invalidOpponent).toMatchObject({ code: "23514", constraint: "battle_sessions_team_b_shape_check" });
  });

  it("требует seed из 32 случайных байт в hex", async () => {
    const player = await newPlayer();

    for (const seed of ["", "xyz", "0123456789abcdef", SEED.toUpperCase(), `${SEED}00`]) {
      const error = await rejection(() => insertBattle({ playerA: player.id, seed }));
      expect(error, seed).toMatchObject({ code: "23514", constraint: "battle_sessions_seed_check" });
    }

    const missing = await rejection(() =>
      getPool().query(
        `INSERT INTO public.battle_sessions (mode, status, catalog_version, player_a, team_a, team_b, expires_at)
         VALUES ('pve', 'active', '1.5', $1, $2::jsonb, $2::jsonb, now() + interval '24 hours')`,
        [player.id, JSON.stringify(TEAM_A)],
      ),
    );
    expect(missing).toMatchObject({ code: "23502" });
  });

  it("держит режим и стороны согласованными", async () => {
    const first = await newPlayer();
    const second = await newPlayer();

    expect(await rejection(() => insertBattle({ mode: "solo", playerA: first.id }))).toMatchObject({
      code: "23514",
      constraint: "battle_sessions_mode_check",
    });

    expect(await rejection(() => insertBattle({ playerA: first.id, playerB: second.id }))).toMatchObject({
      code: "23514",
      constraint: "battle_sessions_players_check",
    });

    expect(
      await rejection(() => insertBattle({ mode: "pvp", status: "active", playerA: first.id, playerB: first.id })),
    ).toMatchObject({ code: "23514", constraint: "battle_sessions_players_check" });

    expect(
      await rejection(() => insertBattle({ status: "waiting", playerA: first.id, teamB: null })),
    ).toMatchObject({ code: "23514", constraint: "battle_sessions_teams_mode_check" });
  });

  it("фиксирует результат только вместе со статусом finished", async () => {
    const player = await newPlayer();
    const id = await insertBattle({ playerA: player.id });

    expect(
      await rejection(() =>
        getPool().query(`UPDATE public.battle_sessions SET status = 'finished', finished_at = now() WHERE id = $1`, [id]),
      ),
    ).toMatchObject({ code: "23514", constraint: "battle_sessions_outcome_check" });

    expect(
      await rejection(() => getPool().query(`UPDATE public.battle_sessions SET outcome = 'win_a' WHERE id = $1`, [id])),
    ).toMatchObject({ code: "23514", constraint: "battle_sessions_outcome_check" });

    expect(
      await rejection(() =>
        getPool().query(`UPDATE public.battle_sessions SET finished_at = now() WHERE id = $1`, [id]),
      ),
    ).toMatchObject({ code: "23514", constraint: "battle_sessions_finished_at_check" });

    expect(
      await rejection(() =>
        getPool().query(
          `UPDATE public.battle_sessions
              SET status = 'finished', finished_at = now(), outcome = 'win_c'
            WHERE id = $1`,
          [id],
        ),
      ),
    ).toMatchObject({ code: "23514", constraint: "battle_sessions_outcome_value_check" });

    expect(
      await rejection(() =>
        getPool().query(
          `UPDATE public.battle_sessions
              SET status = 'finished', finished_at = now(), outcome = 'draw', result = '[]'::jsonb
            WHERE id = $1`,
          [id],
        ),
      ),
    ).toMatchObject({ code: "23514", constraint: "battle_sessions_result_check" });

    const finished = await getPool().query(
      `UPDATE public.battle_sessions
          SET status = 'finished', outcome = 'win_a', finished_at = now(),
              result = '{"winner":0,"rounds":7}'::jsonb, updated_at = now()
        WHERE id = $1
        RETURNING status, result`,
      [id],
    );
    expect(finished.rows[0]).toEqual({ status: "finished", result: { winner: 0, rounds: 7 } });
  });

  it("не принимает неизвестный статус и неизвестную версию каталога", async () => {
    const player = await newPlayer();

    expect(await rejection(() => insertBattle({ playerA: player.id, status: "running" }))).toMatchObject({
      code: "23514",
      constraint: "battle_sessions_status_check",
    });

    expect(await rejection(() => insertBattle({ playerA: player.id, catalogVersion: "9.9" }))).toMatchObject({
      code: "23503",
      constraint: "battle_sessions_catalog_fk",
    });
  });

  it("требует срок жизни в будущем", async () => {
    const player = await newPlayer();

    expect(await rejection(() => insertBattle({ playerA: player.id, expiresAt: anHourAgo() }))).toMatchObject({
      code: "23514",
      constraint: "battle_sessions_expiry_check",
    });
  });

  it("не даёт игроку два незавершённых боя в одной роли", async () => {
    const busy = await newPlayer();
    await insertBattle({ playerA: busy.id });

    expect(await rejection(() => insertBattle({ playerA: busy.id }))).toMatchObject({
      code: "23505",
      constraint: "battle_sessions_player_a_active_uq",
    });

    const host = await newPlayer();
    const waiting = await insertBattle({ mode: "pvp", status: "waiting", playerA: host.id, teamB: null });
    const guest = await newPlayer();
    expect(await joinBattle(waiting, guest.id)).toBe(1);

    const secondHost = await newPlayer();
    const secondWaiting = await insertBattle({
      mode: "pvp",
      status: "waiting",
      playerA: secondHost.id,
      teamB: null,
    });

    expect(await rejection(() => joinBattle(secondWaiting, guest.id))).toMatchObject({
      code: "23505",
      constraint: "battle_sessions_player_b_active_uq",
    });
  });

  it("освобождает игрока после завершения боя", async () => {
    const player = await newPlayer();
    const first = await insertBattle({ playerA: player.id });
    await getPool().query(
      `UPDATE public.battle_sessions
          SET status = 'finished', outcome = 'win_a', finished_at = now(), result = '{"winner":0}'::jsonb
        WHERE id = $1`,
      [first],
    );

    await expect(insertBattle({ playerA: player.id })).resolves.toEqual(expect.any(String));
  });
});

describe("журнал решений battle_actions", () => {
  const action = (battleId: string, requestId: string, overrides: Record<string, unknown> = {}) =>
    getPool().query(
      `INSERT INTO public.battle_actions (session_id, turn_no, side, request_id, decision)
       VALUES ($1, $2, $3, $4, $5::jsonb)`,
      [
        battleId,
        overrides.turnNo ?? 1,
        overrides.side ?? 0,
        requestId,
        JSON.stringify(overrides.decision ?? { cardId: "C001", special: false, target: "1-0" }),
      ],
    );

  it("сохраняет решения по порядку и защищает от повторов", async () => {
    const player = await newPlayer();
    const battleId = await insertBattle({ playerA: player.id });
    const requestId = crypto.randomUUID();

    await action(battleId, requestId);

    expect(await rejection(() => action(battleId, crypto.randomUUID(), { turnNo: 1 }))).toMatchObject({
      code: "23505",
      constraint: "battle_actions_session_turn_uq",
    });

    expect(await rejection(() => action(battleId, requestId, { turnNo: 2 }))).toMatchObject({
      code: "23505",
      constraint: "battle_actions_session_request_uq",
    });

    const rows = await getPool().query<{ side: number; turnNo: number }>(
      `SELECT side, turn_no AS "turnNo" FROM public.battle_actions WHERE session_id = $1 ORDER BY turn_no`,
      [battleId],
    );
    expect(rows.rows).toEqual([{ side: 0, turnNo: 1 }]);
  });

  it("отклоняет некорректные ходы и чужие сессии", async () => {
    const player = await newPlayer();
    const battleId = await insertBattle({ playerA: player.id });

    for (const overrides of [{ turnNo: 0 }, { side: 2 }, { decision: [] }]) {
      const error = await rejection(() => action(battleId, crypto.randomUUID(), overrides));
      expect(error, JSON.stringify(overrides)).toMatchObject({ code: "23514" });
    }

    expect(await rejection(() => action(crypto.randomUUID(), crypto.randomUUID()))).toMatchObject({
      code: "23503",
      constraint: "battle_actions_session_fk",
    });
  });
});

describe("награды battle_rewards", () => {
  const reward = (battleId: string, playerId: string, requestId: string, kind = "xp", amount = 25) =>
    getPool().query(
      `INSERT INTO public.battle_rewards (session_id, player_id, request_id, reward_kind, amount)
       VALUES ($1, $2, $3, $4, $5)`,
      [battleId, playerId, requestId, kind, amount],
    );

  it("начисляет опыт и не даёт начислить его дважды", async () => {
    const player = await newPlayer();
    const battleId = await insertBattle({ playerA: player.id });
    await reward(battleId, player.id, crypto.randomUUID());

    expect(await rejection(() => reward(battleId, player.id, crypto.randomUUID()))).toMatchObject({
      code: "23505",
      constraint: "battle_rewards_session_player_uq",
    });
  });

  it("не допускает наборы, нулевую сумму и повтор requestId", async () => {
    const first = await newPlayer();
    const second = await newPlayer();
    const battleId = await insertBattle({ playerA: first.id });
    const requestId = crypto.randomUUID();

    expect(await rejection(() => reward(battleId, first.id, crypto.randomUUID(), "packs", 1))).toMatchObject({
      code: "23514",
      constraint: "battle_rewards_kind_check",
    });

    expect(await rejection(() => reward(battleId, first.id, crypto.randomUUID(), "xp", 0))).toMatchObject({
      code: "23514",
      constraint: "battle_rewards_amount_check",
    });

    await reward(battleId, first.id, requestId);

    const otherBattle = await insertBattle({ playerA: second.id });
    expect(await rejection(() => reward(otherBattle, first.id, requestId))).toMatchObject({
      code: "23505",
      constraint: "battle_rewards_request_uq",
    });
  });
});

describe("связи и права доступа", () => {
  it("запрещает удалять игрока с боями и сессию с журналом", async () => {
    const player = await newPlayer();
    const battleId = await insertBattle({ playerA: player.id });
    await getPool().query(
      `INSERT INTO public.battle_actions (session_id, turn_no, side, request_id, decision)
       VALUES ($1, 1, 0, gen_random_uuid(), '{}'::jsonb)`,
      [battleId],
    );

    // Код ошибки зависит от версии PostgreSQL (23503 до 18, 23001 с 18),
    // поэтому проверяется имя ограничения — оно стабильно.
    const playerDelete = await rejection(() => getPool().query(`DELETE FROM public.players WHERE id = $1`, [player.id]));
    expect(playerDelete.constraint).toBe("battle_sessions_player_a_fk");
    expect(["23503", "23001"]).toContain(playerDelete.code);

    const sessionDelete = await rejection(() =>
      getPool().query(`DELETE FROM public.battle_sessions WHERE id = $1`, [battleId]),
    );
    expect(sessionDelete.constraint).toBe("battle_actions_session_fk");
    expect(["23503", "23001"]).toContain(sessionDelete.code);
  });

  it("выдаёт роли приложения только необходимые права", async () => {
    const expectations: Array<[string, string, boolean]> = [
      ["battle_sessions", "SELECT", true],
      ["battle_sessions", "INSERT", true],
      ["battle_sessions", "UPDATE", true],
      ["battle_sessions", "DELETE", false],
      ["battle_actions", "SELECT", true],
      ["battle_actions", "INSERT", true],
      ["battle_actions", "UPDATE", false],
      ["battle_actions", "DELETE", false],
      ["battle_rewards", "SELECT", true],
      ["battle_rewards", "INSERT", true],
      ["battle_rewards", "UPDATE", false],
      ["battle_rewards", "DELETE", false],
    ];

    for (const [table, privilege, allowed] of expectations) {
      const result = await getPool().query<{ allowed: boolean }>(
        `SELECT has_table_privilege($1, $2, $3) AS allowed`,
        [APP_ROLE, `public.${table}`, privilege],
      );
      expect(result.rows[0]?.allowed, `${table} ${privilege}`).toBe(allowed);
    }
  });

  it("держит RLS выключенным: доступ только через серверную роль", async () => {
    const result = await getPool().query<{ table: string; rls: boolean }>(
      `SELECT c.relname AS "table", c.relrowsecurity AS rls
         FROM pg_class c
        WHERE c.relnamespace = 'public'::regnamespace
          AND c.relname IN ('battle_sessions', 'battle_actions', 'battle_rewards')`,
    );

    expect(result.rows).toHaveLength(3);
    for (const row of result.rows) {
      expect(row.rls, row.table).toBe(false);
    }
  });

  it("хранит seed, составы и журнал в ожидаемых типах", async () => {
    const result = await getPool().query<{ table: string; column: string; type: string; nullable: string }>(
      `SELECT table_name AS "table", column_name AS "column", data_type AS "type", is_nullable AS nullable
         FROM information_schema.columns
        WHERE table_schema = 'public'
          AND (table_name, column_name) IN (
            ('battle_sessions', 'seed'),
            ('battle_sessions', 'team_a'),
            ('battle_sessions', 'team_b'),
            ('battle_sessions', 'result'),
            ('battle_sessions', 'turn_no'),
            ('battle_actions', 'decision'),
            ('battle_actions', 'request_id'),
            ('battle_rewards', 'reward_kind')
          )`,
    );

    const byColumn = Object.fromEntries(result.rows.map((row) => [`${row.table}.${row.column}`, row]));
    expect(byColumn["battle_sessions.seed"]).toMatchObject({ type: "text", nullable: "NO" });
    expect(byColumn["battle_sessions.team_a"]).toMatchObject({ type: "jsonb", nullable: "NO" });
    expect(byColumn["battle_sessions.team_b"]).toMatchObject({ type: "jsonb", nullable: "YES" });
    expect(byColumn["battle_sessions.result"]).toMatchObject({ type: "jsonb", nullable: "YES" });
    expect(byColumn["battle_sessions.turn_no"]).toMatchObject({ type: "integer", nullable: "NO" });
    expect(byColumn["battle_actions.decision"]).toMatchObject({ type: "jsonb", nullable: "NO" });
    expect(byColumn["battle_actions.request_id"]).toMatchObject({ type: "uuid", nullable: "NO" });
    expect(byColumn["battle_rewards.reward_kind"]).toMatchObject({ type: "text", nullable: "NO" });
  });
});
