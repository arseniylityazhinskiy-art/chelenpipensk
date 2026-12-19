import "server-only";
import { Pool } from "pg";

const requiredEnvironmentVariables = [
  "PGHOST",
  "PGPORT",
  "PGDATABASE",
  "PGUSER",
  "PGPASSWORD",
] as const;

type PostgresEnvironment = {
  host: string;
  port: number;
  database: string;
  user: string;
  password: string;
};

declare global {
  // Reuse the pool across Next.js development hot reloads.
  var postgresPool: Pool | undefined;
}

function readPostgresEnvironment(): PostgresEnvironment {
  const missing = requiredEnvironmentVariables.filter(
    (name) => !process.env[name]?.trim(),
  );

  if (missing.length > 0) {
    throw new Error(
      `Missing required PostgreSQL environment variables: ${missing.join(", ")}`,
    );
  }

  const port = Number(process.env.PGPORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PGPORT must be an integer between 1 and 65535.");
  }

  return {
    host: process.env.PGHOST!.trim(),
    port,
    database: process.env.PGDATABASE!.trim(),
    user: process.env.PGUSER!.trim(),
    password: process.env.PGPASSWORD!,
  };
}

export function getPool(): Pool {
  if (globalThis.postgresPool) {
    return globalThis.postgresPool;
  }

  const pool = new Pool({
    ...readPostgresEnvironment(),
    max: 5,
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 30_000,
  });

  // Do not log driver errors here because they can contain connection details.
  pool.on("error", () => {
    console.error("Unexpected error from an idle PostgreSQL connection.");
  });

  globalThis.postgresPool = pool;
  return pool;
}

/**
 * Закрывает общий пул соединений. Нужно для корректного завершения
 * тестовых процессов; в рантайме приложения не используется.
 */
export async function closePool(): Promise<void> {
  const pool = globalThis.postgresPool;
  if (!pool) return;

  globalThis.postgresPool = undefined;
  await pool.end();
}
