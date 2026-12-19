/**
 * Проверки, которые выполняются только в Node.js-рантайме при старте сервера.
 *
 * Модуль намеренно отделён от `instrumentation.ts`: Next.js собирает
 * `instrumentation.ts` и для Edge Runtime, где `process.exit`/`process.exitCode`
 * недоступны. Turbopack предупреждает о таких API даже при рантайм-проверке
 * `NEXT_RUNTIME`, поэтому весь Node.js-код живёт здесь и подключается
 * динамическим импортом только в ветке Node.js.
 */

export type StartupOptions = {
  /** Переопределение завершения процесса — используется в тестах. */
  exit?: (code: number) => void;
};

/**
 * Проверяет production-конфигурацию и предупреждает о ненастроенном прокси.
 *
 * Без `STRICT_ENV_CHECK=1` при проблемах с окружением выводится одно
 * предупреждение и запуск продолжается. Со `STRICT_ENV_CHECK=1` выводится
 * ошибка, выставляется код возврата 1 и процесс завершается, чтобы supervisor
 * не оставил «живой, но не слушающий порт» сервис.
 */
export async function runStartupChecks(options: StartupOptions = {}): Promise<void> {
  const { applyProductionEnvironmentPolicy, EnvironmentConfigurationError } = await import(
    "./environment"
  );

  try {
    applyProductionEnvironmentPolicy();
  } catch (error) {
    if (!(error instanceof EnvironmentConfigurationError)) throw error;

    // Сообщение содержит только имена переменных и суть проблем.
    console.error(error.message);
    process.exitCode = 1;
    // Небольшая задержка нужна, чтобы запись успела попасть в лог до выхода.
    const exit = options.exit ?? ((code: number) => { setTimeout(() => process.exit(code), 50); });
    exit(1);
    throw error;
  }

  try {
    const { warnAboutProxyConfiguration } = await import("../rate-limit/proxy");
    warnAboutProxyConfiguration();
  } catch (error) {
    console.warn(
      "[rate-limit] Failed to evaluate TRUSTED_PROXY_IP_HEADER configuration:",
      error instanceof Error ? error.message : "unknown error",
    );
  }
}
