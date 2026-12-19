import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { getPool } from "@/lib/db";
import { assertSafeTestConfig } from "./harness/config";
import {
  applyMigrations,
  dropDatabase,
  ensureMigrationPrerequisites,
  listMigrationFiles,
  recreateDatabase,
} from "./harness/database";

const EXPECTED_TABLES = [
  "auth_rate_limits",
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

const EXPECTED_CONSTRAINTS = [
  "auth_rate_limits_pkey",
  "pack_openings_request_uq",
  "pack_transactions_amount_by_kind_check",
  "pack_transactions_kind_check",
  "pack_transactions_request_uq",
  "player_collection_pk",
  "player_deck_cards_position_uq",
  "player_decks_player_fk",
  "player_sessions_player_fk",
];

const SCRATCH_DATABASE = "chelenpipensk_test_verify";

describe("миграции на чистой базе", () => {
  it("применяет все файлы миграций по порядку", () => {
    const files = listMigrationFiles();

    expect(files).toEqual([
      "202612150001_initial_game_core.sql",
      "202612160001_auth_rate_limits.sql",
    ]);
  });

  it("создаёт все ожидаемые таблицы", async () => {
    const result = await getPool().query<{ table: string }>(
      `SELECT table_name AS "table"
         FROM information_schema.tables
        WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`,
    );
    const tables = result.rows.map((row) => row.table).sort();

    expect(tables).toEqual(EXPECTED_TABLES);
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

  it("создаёт ключевые ограничения целостности", async () => {
    const result = await getPool().query<{ name: string }>(
      `SELECT conname AS name
         FROM pg_constraint
        WHERE conrelid IN (
                SELECT c.oid FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace
              )
          AND conname = ANY($1::text[])`,
      [EXPECTED_CONSTRAINTS],
    );

    expect(result.rows.map((row) => row.name).sort()).toEqual([...EXPECTED_CONSTRAINTS].sort());
  });

  it("регистрирует каталог 1.5 с хешем утверждённого файла", async () => {
    const catalogBytes = readFileSync(join(process.cwd(), "lib", "catalog.json"));
    const expectedHash = createHash("sha256").update(catalogBytes).digest("hex");
    const result = await getPool().query<{ version: string; source: string; contentHash: string | null }>(
      `SELECT version, source, content_hash AS "contentHash" FROM public.catalog_releases`,
    );

    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]).toEqual({
      version: "1.5",
      source: "lib/catalog.json",
      contentHash: expectedHash,
    });
  });

  describe("повторное применение", () => {
    afterAll(async () => {
      await dropDatabase(assertSafeTestConfig(), SCRATCH_DATABASE);
    });

    it("отклоняется на отдельной базе и не портит основную", async () => {
      const config = assertSafeTestConfig();

      await recreateDatabase(config, SCRATCH_DATABASE);
      await ensureMigrationPrerequisites(config, SCRATCH_DATABASE);
      await applyMigrations(config, SCRATCH_DATABASE);

      await expect(applyMigrations(config, SCRATCH_DATABASE)).rejects.toThrow(/already exists|42P07/i);

      // Основная тестовая база продолжает работать: повторный прогон не задел её.
      const main = await getPool().query<{ count: string }>(
        `SELECT count(*)::text AS count FROM public.catalog_releases`,
      );
      expect(Number(main.rows[0]?.count)).toBe(1);
    });
  });
});
