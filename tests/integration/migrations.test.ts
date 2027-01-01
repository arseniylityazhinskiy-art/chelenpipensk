import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { getPool } from "@/lib/db";
import {
  applySqlFiles,
  deployDatabase,
  listDeploymentFiles,
} from "../../scripts/db/deploy";
import { assertSafeTestConfig } from "./harness/config";
import { dropDatabase, recreateDatabase, toDeploymentTarget } from "./harness/database";

const EXPECTED_TABLES = [
  "auth_rate_limits",
  "battle_actions",
  "battle_rewards",
  "battle_sessions",
  "card_crafts",
  "catalog_releases",
  "pack_openings",
  "pack_transactions",
  "player_collection",
  "player_deck_cards",
  "player_decks",
  "player_sessions",
  "player_wallets",
  "players",
];

const EXPECTED_NAMED_INDEXES = [
  "pack_transactions_level_uq",
  "auth_rate_limits_window_started_idx",
  "battle_rewards_player_created_idx",
  "battle_sessions_expiry_idx",
  "battle_sessions_player_a_active_uq",
  "battle_sessions_player_a_created_idx",
  "battle_sessions_player_b_active_uq",
  "battle_sessions_player_b_created_idx",
  "battle_sessions_waiting_pvp_idx",
  "pack_openings_player_created_idx",
  "pack_transactions_player_created_idx",
  "player_sessions_player_expiry_idx",
];

const EXPECTED_PRIMARY_KEYS = [
  "auth_rate_limits_pkey",
  "battle_actions_pkey",
  "battle_rewards_pkey",
  "battle_sessions_pkey",
  "card_crafts_pkey",
  "catalog_releases_pkey",
  "pack_openings_pkey",
  "pack_transactions_pkey",
  "player_collection_pk",
  "player_deck_cards_pk",
  "player_decks_pkey",
  "player_sessions_pkey",
  "player_wallets_pkey",
  "players_pkey",
];

const EXPECTED_UNIQUE_CONSTRAINTS = [
  "battle_actions_session_request_uq",
  "battle_actions_session_turn_uq",
  "battle_rewards_request_uq",
  "battle_rewards_session_player_uq",
  "pack_openings_request_uq",
  "pack_transactions_request_uq",
  "player_deck_cards_position_uq",
  "player_decks_player_id_key",
  "player_sessions_token_hash_key",
  "players_telegram_id_key",
];

const EXPECTED_FOREIGN_KEYS = [
  "battle_actions_session_fk",
  "battle_rewards_player_fk",
  "battle_rewards_session_fk",
  "battle_sessions_catalog_fk",
  "battle_sessions_player_a_fk",
  "battle_sessions_player_b_fk",
  "card_crafts_catalog_fk",
  "card_crafts_player_fk",
  "pack_openings_catalog_fk",
  "pack_openings_player_fk",
  "pack_transactions_player_fk",
  "player_collection_catalog_fk",
  "player_collection_player_fk",
  "player_deck_cards_deck_fk",
  "player_decks_catalog_fk",
  "player_decks_player_fk",
  "player_sessions_player_fk",
  "player_wallets_player_fk",
];

const EXPECTED_CHECK_CONSTRAINTS = [
  "battle_actions_decision_check",
  "battle_actions_side_check",
  "battle_actions_turn_check",
  "battle_rewards_amount_check",
  "battle_rewards_kind_check",
  "battle_sessions_expiry_check",
  "battle_sessions_finished_at_check",
  "battle_sessions_mode_check",
  "battle_sessions_outcome_check",
  "battle_sessions_outcome_value_check",
  "battle_sessions_players_check",
  "battle_sessions_pvp_ready_check",
  "battle_sessions_result_check",
  "battle_sessions_seed_check",
  "battle_sessions_status_check",
  "battle_sessions_team_a_shape_check",
  "battle_sessions_team_b_shape_check",
  "battle_sessions_teams_mode_check",
  "battle_sessions_turn_check",
  "battle_sessions_updated_at_check",
  "battle_sessions_waiting_check",
  "card_crafts_trade_check",
  "pack_transactions_amount_by_kind_check",
  "pack_transactions_kind_check",
  "pack_transactions_level_check",
  "player_sessions_expiry_check",
  "player_sessions_revocation_check",
];

const SCRATCH_DATABASE = "chelenpipensk_test_verify";

describe("развёртывание схемы на чистой базе", () => {
  it("применяет только файлы миграций в правильном порядке", () => {
    expect(listDeploymentFiles()).toEqual([
      "202612150001_initial_game_core.sql",
      "202612160001_auth_rate_limits.sql",
      "202612170001_battle_sessions.sql",
      "202612230001_catalog_1_6.sql",
      "202612290001_player_catalog_1_6.sql",
      "202612300001_card_crafts.sql",
      "202612310001_private_pvp.sql",
      "202701010001_tutorial.sql",
      "202701020001_card_rest.sql",
      "202701030001_level_grants.sql",
      "202701040001_rules_v3.sql",
    ]);
  });

  it("создаёт все ожидаемые таблицы", async () => {
    const result = await getPool().query<{ table: string }>(
      `SELECT table_name AS "table"
         FROM information_schema.tables
        WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`,
    );

    expect(result.rows.map((row) => row.table).sort()).toEqual(EXPECTED_TABLES);
  });

  it("не содержит объектов старой схемы supabase/schema.sql", async () => {
    const result = await getPool().query<{ table: string }>(
      `SELECT table_name AS "table"
         FROM information_schema.tables
        WHERE table_schema = 'public'
          AND table_name = ANY($1::text[])`,
      [["abilities", "cards", "characters", "game_events"]],
    );

    expect(result.rows).toHaveLength(0);
  });

  it("создаёт индексы: именованные и обслуживающие первичные/уникальные ключи", async () => {
    const result = await getPool().query<{ name: string }>(
      `SELECT indexname AS name FROM pg_indexes WHERE schemaname = 'public'`,
    );
    const names = result.rows.map((row) => row.name);

    for (const index of EXPECTED_NAMED_INDEXES) {
      expect(names, `индекс ${index}`).toContain(index);
    }

    // 14 индексов первичных ключей + 10 уникальных ограничений + 12 именованных
    // (в том числе частичные индексы боёв: один незавершённый бой на игрока).
    expect(names).toHaveLength(36);
  });

  it("создаёт первичные и уникальные ключи", async () => {
    const result = await getPool().query<{ name: string; type: string }>(
      `SELECT conname AS name, contype AS type
         FROM pg_constraint
        WHERE conrelid IN (SELECT c.oid FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace)`,
    );

    const primaryKeys = result.rows.filter((row) => row.type === "p").map((row) => row.name).sort();
    const uniqueKeys = result.rows.filter((row) => row.type === "u").map((row) => row.name).sort();

    expect(primaryKeys).toEqual(EXPECTED_PRIMARY_KEYS);
    expect(uniqueKeys).toEqual(EXPECTED_UNIQUE_CONSTRAINTS);
  });

  it("создаёт внешние ключи со стратегией RESTRICT", async () => {
    const result = await getPool().query<{ name: string; onDelete: string }>(
      `SELECT conname AS name, confdeltype AS "onDelete"
         FROM pg_constraint
        WHERE contype = 'f'
          AND conrelid IN (SELECT c.oid FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace)`,
    );

    expect(result.rows.map((row) => row.name).sort()).toEqual(EXPECTED_FOREIGN_KEYS);
    for (const foreignKey of result.rows) {
      expect(foreignKey.onDelete, `ON DELETE для ${foreignKey.name}`).toBe("r");
    }
  });

  it("создаёт CHECK-ограничения, включая именованные", async () => {
    const result = await getPool().query<{ name: string }>(
      `SELECT conname AS name
         FROM pg_constraint
        WHERE contype = 'c'
          AND conrelid IN (SELECT c.oid FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace)`,
    );
    const names = result.rows.map((row) => row.name);

    for (const constraint of EXPECTED_CHECK_CONSTRAINTS) {
      expect(names, `ограничение ${constraint}`).toContain(constraint);
    }
    // 27 именованных (в том числе все ограничения боёв) + 16 автоматически названных.
    expect(names).toHaveLength(43);
    expect(names).toContain("player_collection_rest_remaining_check");
    expect(names).toContain("battle_sessions_rules_version_check");
  });

  it("сохраняет каталог 1.5 и регистрирует 1.6 с хешем актуального файла", async () => {
    const catalogBytes = readFileSync(join(process.cwd(), "lib", "catalog.json"));
    const expectedHash = createHash("sha256").update(catalogBytes).digest("hex");
    const result = await getPool().query<{
      version: string;
      source: string;
      contentHash: string | null;
    }>(`SELECT version, source, content_hash AS "contentHash" FROM public.catalog_releases ORDER BY version`);

    expect(result.rows).toHaveLength(2);
    expect(result.rows[0]).toEqual({
      version: "1.5",
      source: "lib/catalog.json",
      contentHash: "2f527f452061c19f603810bb43bece087780c1c4028237a20fcbec9be41c12d7",
    });
    expect(result.rows[1]).toEqual({
      version: "1.6",
      source: "lib/catalog.json",
      contentHash: expectedHash,
    });
  });

  describe("повторное применение", () => {
    afterAll(async () => {
      await dropDatabase(assertSafeTestConfig(), SCRATCH_DATABASE);
    });

    it("отклоняется с ошибкой 42P07 и не портит основную базу", async () => {
      const config = assertSafeTestConfig();
      const scratchTarget = toDeploymentTarget(config, SCRATCH_DATABASE);

      await recreateDatabase(config, SCRATCH_DATABASE);
      await deployDatabase(scratchTarget);

      await expect(
        applySqlFiles(scratchTarget, listDeploymentFiles()),
      ).rejects.toMatchObject({ code: "42P07" });

      const main = await getPool().query<{ count: string }>(
        `SELECT count(*)::text AS count FROM public.catalog_releases`,
      );
      expect(Number(main.rows[0]?.count)).toBe(2);
    });
  });
});
