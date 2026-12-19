/**
 * Хук запуска сервера Next.js.
 *
 * 1. В production проверяет обязательные переменные окружения
 *    (`APP_ORIGIN`, `TELEGRAM_BOT_TOKEN`, `PG*`).
 *    - Без `STRICT_ENV_CHECK=1` — одно предупреждение в лог, запуск продолжается.
 *    - Со `STRICT_ENV_CHECK=1` — сообщение об ошибке и завершение процесса с
 *      кодом 1, чтобы supervisor (systemd) увидел падение и не оставил
 *      «живой, но не слушающий порт» сервис.
 * 2. Дополнительно сообщает, что лимит по IP не работает, если
 *    `TRUSTED_PROXY_IP_HEADER` не настроен или имеет неподдерживаемое значение.
 *    Это предупреждение никогда не останавливает запуск.
 */

export type RegisterOptions = {
  /** Переопределение завершения процесса — используется в тестах. */
  exit?: (code: number) => void;
};

export async function register(options: RegisterOptions = {}) {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  const { applyProductionEnvironmentPolicy, EnvironmentConfigurationError } = await import(
    "./lib/config/environment"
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
    const { warnAboutProxyConfiguration } = await import("./lib/rate-limit/proxy");
    warnAboutProxyConfiguration();
  } catch (error) {
    console.warn(
      "[rate-limit] Failed to evaluate TRUSTED_PROXY_IP_HEADER configuration:",
      error instanceof Error ? error.message : "unknown error",
    );
  }
}
