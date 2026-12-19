import { getDatabaseHealth, isDiagnosticsAuthorized } from "@/lib/health/database-health";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" } as const;

/**
 * Публичный ответ — только факт доступности и время проверки.
 * Подробности (checks, error) доступны лишь при верном DB_CHECK_TOKEN,
 * поэтому нагрузка на БД не зависит от числа публичных запросов:
 * результат кешируется на 30 секунд, а проба выполняется одна на всех.
 */
export async function GET(request: Request) {
  const diagnostics = isDiagnosticsAuthorized(request.headers.get("authorization"));
  const { health, stale } = await getDatabaseHealth({ force: diagnostics });
  const status = health.ok ? 200 : 503;

  if (!diagnostics) {
    return Response.json({ ok: health.ok, checkedAt: health.checkedAt }, { status, headers: NO_STORE });
  }

  return Response.json(
    {
      ok: health.ok,
      checkedAt: health.checkedAt,
      stale,
      checks: health.checks,
      ...(health.errorCode ? { error: health.errorCode } : {}),
    },
    { status, headers: NO_STORE },
  );
}
