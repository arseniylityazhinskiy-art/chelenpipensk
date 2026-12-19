import {
  applyMigrations,
  dropDatabase,
  ensureMigrationPrerequisites,
  listMigrationFiles,
  recreateDatabase,
} from "./harness/database";
import { assertSafeTestConfig } from "./harness/config";

/**
 * Выполняется один раз перед всеми интеграционными тестами.
 * База создаётся заново, миграции применяются только к ней,
 * а teardown удаляет её даже при падении тестов.
 */
export default async function setup() {
  const config = assertSafeTestConfig();
  const files = listMigrationFiles();

  await recreateDatabase(config);
  await ensureMigrationPrerequisites(config);
  await applyMigrations(config);

  console.log(
    `[integration] база ${config.database}@${config.host}:${config.port} создана, применено миграций: ${files.length}`,
  );

  return async () => {
    await dropDatabase(config);
    console.log(`[integration] база ${config.database} удалена`);
  };
}
