import { afterAll, beforeAll } from "vitest";
import { closePool, getPool } from "@/lib/db";
import { assertDisposableDatabaseName, assertSafeTestConfig } from "./harness/config";

/**
 * Повторная проверка в каждом воркере: конфигурация валидируется ещё раз,
 * а фактическое имя базы сверяется с ожидаемым до выполнения тестовых запросов.
 */
beforeAll(async () => {
  const config = assertSafeTestConfig();
  const result = await getPool().query<{ name: string }>("SELECT current_database() AS name");
  const actual = result.rows[0]?.name ?? "";

  assertDisposableDatabaseName(actual);

  if (actual !== config.database) {
    throw new Error(
      `Соединение выполнено с базой "${actual}", а ожидалась временная "${config.database}". Тесты остановлены.`,
    );
  }
});

afterAll(async () => {
  await closePool();
});
