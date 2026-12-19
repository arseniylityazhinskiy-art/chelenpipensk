import { getPool } from "@/lib/db";

export const runtime = "nodejs";

export async function GET() {
  let databaseConnected = false;
  let catalogVersion15Found = false;

  try {
    const pool = getPool();
    const databaseCheck = await pool.query<{ result: number }>("SELECT 1 AS result");
    databaseConnected = databaseCheck.rows[0]?.result === 1;

    if (!databaseConnected) {
      throw new Error("PostgreSQL health query returned an unexpected result.");
    }

    const catalogCheck = await pool.query<{ found: boolean }>(
      "SELECT EXISTS (SELECT 1 FROM public.catalog_releases WHERE version = $1) AS found",
      ["1.5"],
    );
    catalogVersion15Found = catalogCheck.rows[0]?.found === true;

    const ok = databaseConnected && catalogVersion15Found;

    return Response.json(
      {
        ok,
        checks: {
          database: databaseConnected,
          catalogVersion15: catalogVersion15Found,
        },
        ...(ok ? {} : { error: "Database health check failed." }),
      },
      { status: ok ? 200 : 500 },
    );
  } catch {
    return Response.json(
      {
        ok: false,
        checks: {
          database: databaseConnected,
          catalogVersion15: catalogVersion15Found,
        },
        error: "Database health check failed.",
      },
      { status: 500 },
    );
  }
}
