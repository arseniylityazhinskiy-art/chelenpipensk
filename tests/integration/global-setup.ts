import { deployDatabase } from "../../scripts/db/deploy";
import { assertSafeTestConfig } from "./harness/config";
import { dropDatabase, recreateDatabase, toDeploymentTarget } from "./harness/database";

/**
 * Выполняется один раз перед всеми интеграционными тестами.
 * База создаётся с нуля (TEMPLATE template0), схема приводится тем же
 * кодом, что используется при развёртывании, а teardown удаляет базу
 * даже при падении тестов.
 */
export default async function setup() {
  const config = assertSafeTestConfig();

  await recreateDatabase(config);
  const deployment = await deployDatabase(toDeploymentTarget(config));

  console.log(
    `[integration] база ${config.database}@${config.host}:${config.port} создана, ` +
      `применено миграций: ${deployment.migrations.length}, каталог ${deployment.catalogVersion} проверен по SHA-256`,
  );

  return async () => {
    await dropDatabase(config);
    console.log(`[integration] база ${config.database} удалена`);
  };
}
