import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import type { Pool, PoolClient, QueryResultRow } from "pg";
import { getPool } from "@/lib/db";

export const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;
const SESSION_TTL_MILLISECONDS = SESSION_TTL_SECONDS * 1000;
const DEVELOPMENT_COOKIE_NAME = "nashi_ludi_session";
const PRODUCTION_COOKIE_NAME = "__Host-nashi_ludi_session";

export type CurrentPlayer = {
  id: string;
  telegramId: string;
  displayName: string;
  username: string | null;
  avatarUrl: string | null;
  xp: number;
};

type PlayerRow = QueryResultRow & CurrentPlayer;

export function getSessionCookieName(isProduction = process.env.NODE_ENV === "production") {
  return isProduction ? PRODUCTION_COOKIE_NAME : DEVELOPMENT_COOKIE_NAME;
}

export function getSessionCookieOptions(isProduction = process.env.NODE_ENV === "production") {
  return {
    httpOnly: true,
    secure: isProduction,
    sameSite: "lax" as const,
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  };
}

export function hashSessionToken(token: string): Buffer {
  return createHash("sha256").update(token).digest();
}

export function isValidSessionToken(token: string): boolean {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return false;
  const decoded = Buffer.from(token, "base64url");
  return decoded.length === 32 && decoded.toString("base64url") === token;
}

export async function createSession(
  client: Pick<PoolClient, "query">,
  playerId: string,
  now = new Date(),
): Promise<{ token: string; expiresAt: Date }> {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MILLISECONDS);

  await client.query(
    `INSERT INTO public.player_sessions (player_id, token_hash, expires_at)
     VALUES ($1, $2, $3)`,
    [playerId, hashSessionToken(token), expiresAt],
  );

  return { token, expiresAt };
}

export async function findPlayerBySessionToken(
  pool: Pick<Pool, "query">,
  token: string,
): Promise<CurrentPlayer | null> {
  if (!isValidSessionToken(token)) return null;

  const result = await pool.query<PlayerRow>(
    `SELECT p.id::text AS id,
            p.telegram_id::text AS "telegramId",
            p.display_name AS "displayName",
            p.username,
            p.avatar_url AS "avatarUrl",
            p.xp
       FROM public.player_sessions AS s
       JOIN public.players AS p ON p.id = s.player_id
      WHERE s.token_hash = $1
        AND s.revoked_at IS NULL
        AND s.expires_at > now()
      LIMIT 1`,
    [hashSessionToken(token)],
  );

  return result.rows[0] ?? null;
}

export async function revokeSessionToken(
  pool: Pick<Pool, "query">,
  token: string,
): Promise<void> {
  if (!isValidSessionToken(token)) return;

  await pool.query(
    `UPDATE public.player_sessions
        SET revoked_at = now()
      WHERE token_hash = $1
        AND revoked_at IS NULL`,
    [hashSessionToken(token)],
  );
}

export async function getCurrentPlayer(): Promise<CurrentPlayer | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(getSessionCookieName())?.value;
  if (!token) return null;

  return findPlayerBySessionToken(getPool(), token);
}
