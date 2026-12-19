/**
 * Хук запуска сервера Next.js.
 *
 * В production проверяет, что лимит по IP действительно работает: если
 * `TRUSTED_PROXY_IP_HEADER` не настроен или имеет неподдерживаемое значение,
 * в лог попадает предупреждение. Отсутствие переменной не мешает старту.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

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
