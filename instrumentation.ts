/**
 * Хук запуска сервера Next.js.
 *
 * Next.js собирает этот файл и для Edge Runtime, где Node.js-API (завершение
 * процесса, работа с базой) недоступны, а Turbopack предупреждает об их
 * использовании даже при рантайм-проверке `NEXT_RUNTIME`. Поэтому здесь нет
 * ничего, кроме проверки рантайма: вся серверная логика лежит в
 * `lib/config/startup.ts` и подключается динамическим импортом только для
 * Node.js-рантайма.
 *
 * Поведение не изменилось:
 * 1. В production проверяются обязательные переменные окружения
 *    (`APP_ORIGIN`, `TELEGRAM_BOT_TOKEN`, `PG*`).
 *    - Без `STRICT_ENV_CHECK=1` — одно предупреждение в лог, запуск продолжается.
 *    - Со `STRICT_ENV_CHECK=1` — сообщение об ошибке и завершение процесса с
 *      кодом 1.
 * 2. Предупреждение о том, что лимит по IP не работает, если
 *    `TRUSTED_PROXY_IP_HEADER` не настроен или имеет неподдерживаемое значение.
 *    Оно никогда не останавливает запуск.
 */

export type RegisterOptions = {
  /** Переопределение завершения процесса — используется в тестах. */
  exit?: (code: number) => void;
};

export async function register(options: RegisterOptions = {}): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  const { runStartupChecks } = await import("./lib/config/startup");
  await runStartupChecks(options);
}
