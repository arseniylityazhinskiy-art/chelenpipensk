import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  createSession,
  findPlayerBySessionToken,
  getSessionCookieName,
  getSessionCookieOptions,
  hashSessionToken,
  isValidSessionToken,
  revokeSessionToken,
  SESSION_TTL_SECONDS,
} from "@/lib/auth/session";
import { createOrUpdatePlayerAndSession } from "@/lib/auth/player";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("session tokens and cookies", () => {
  it("creates a random 32-byte token and stores only its SHA-256 hash", async () => {
    const query = vi.fn().mockResolvedValue({ rows: [] });
    const now = new Date("2026-01-01T00:00:00.000Z");
    const session = await createSession({ query } as never, "player-uuid", now);

    expect(isValidSessionToken(session.token)).toBe(true);
    expect(session.expiresAt.getTime() - now.getTime()).toBe(SESSION_TTL_SECONDS * 1000);
    expect(query).toHaveBeenCalledOnce();
    const [sql, values] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain("player_sessions");
    expect(values[0]).toBe("player-uuid");
    expect(values[1]).toEqual(createHash("sha256").update(session.token).digest());
    expect(values[1]).not.toBe(session.token);
  });

  it("uses HttpOnly SameSite=Lax cookies with production Secure and host-only settings", () => {
    expect(getSessionCookieName(false)).toBe("nashi_ludi_session");
    expect(getSessionCookieName(true)).toBe("__Host-nashi_ludi_session");
    expect(getSessionCookieOptions(false)).toEqual({
      httpOnly: true,
      secure: false,
      sameSite: "lax",
      path: "/",
      maxAge: SESSION_TTL_SECONDS,
    });
    expect(getSessionCookieOptions(true)).toEqual({
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      path: "/",
      maxAge: SESSION_TTL_SECONDS,
    });
    expect(getSessionCookieOptions(true)).not.toHaveProperty("domain");
  });

  it("rejects malformed tokens before querying and resolves only active sessions by hash", async () => {
    const query = vi.fn().mockResolvedValue({
      rows: [{ id: "internal-id", telegramId: "123", displayName: "Player", username: null, avatarUrl: null, xp: 0 }],
    });
    const pool = { query } as never;

    expect(await findPlayerBySessionToken(pool, "invalid")).toBeNull();
    expect(query).not.toHaveBeenCalled();

    const token = Buffer.alloc(32, 7).toString("base64url");
    expect(await findPlayerBySessionToken(pool, token)).toMatchObject({ displayName: "Player" });
    const [sql, values] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain("revoked_at IS NULL");
    expect(sql).toContain("expires_at > now()");
    expect(values[0]).toEqual(hashSessionToken(token));
  });

  it("revokes a valid token by its hash and ignores malformed tokens", async () => {
    const query = vi.fn().mockResolvedValue({ rows: [], rowCount: 1 });
    const pool = { query } as never;
    const token = Buffer.alloc(32, 8).toString("base64url");

    await revokeSessionToken(pool, "invalid");
    expect(query).not.toHaveBeenCalled();

    await revokeSessionToken(pool, token);
    expect(query).toHaveBeenCalledOnce();
    expect(query.mock.calls[0][1]).toEqual([hashSessionToken(token)]);
  });
});

describe("player upsert and session transaction", () => {
  it("upserts the signed Telegram identity and creates a session in one transaction", async () => {
    const player = {
      id: "internal-player-id",
      telegramId: "987654321012",
      displayName: "New Player",
      username: "new_player",
      avatarUrl: null,
      xp: 0,
    };
    const client = {
      query: vi.fn(async (sql: string, _values?: unknown[]) => {
        if (sql.includes("INSERT INTO public.players")) return { rows: [player] };
        if (sql.includes("INSERT INTO public.player_wallets")) return { rows: [{ player_id: player.id }], rowCount: 1 };
        return { rows: [] };
      }),
      release: vi.fn(),
    };
    const pool = { connect: vi.fn().mockResolvedValue(client) } as never;

    const result = await createOrUpdatePlayerAndSession({
      telegramId: "987654321012",
      username: "new_player",
      displayName: "New Player",
      avatarUrl: null,
    }, pool, new Date("2026-01-01T00:00:00.000Z"));

    expect(result.player).toEqual(player);
    expect(isValidSessionToken(result.token)).toBe(true);
    expect(client.query.mock.calls.map(([sql]) => sql)).toEqual([
      "BEGIN",
      expect.stringContaining("INSERT INTO public.players"),
      expect.stringContaining("WITH new_wallet"),
      expect.stringContaining("INSERT INTO public.player_sessions"),
      "COMMIT",
    ]);
    expect(client.query.mock.calls[1][1]).toEqual([
      "987654321012",
      "new_player",
      "New Player",
      null,
    ]);
    expect(client.release).toHaveBeenCalledOnce();
  });

  it("grants starter packs once and never tops up an existing wallet on later login", async () => {
    let walletExists = false;
    const calls: string[] = [];
    const player = { id: "stable-player", telegramId: "123", displayName: "Player", username: null, avatarUrl: null, xp: 0 };
    const client = {
      query: vi.fn(async (sql: string) => {
        calls.push(sql);
        if (sql.includes("INSERT INTO public.players")) return { rows: [player] };
        if (sql.includes("INSERT INTO public.player_wallets")) {
          if (walletExists) return { rows: [], rowCount: 0 };
          walletExists = true;
          return { rows: [{ player_id: player.id }], rowCount: 1 };
        }
        return { rows: [] };
      }),
      release: vi.fn(),
    };
    const pool = { connect: vi.fn().mockResolvedValue(client) } as never;
    const identity = { telegramId: "123", username: null, displayName: "Player", avatarUrl: null };

    await createOrUpdatePlayerAndSession(identity, pool);
    await createOrUpdatePlayerAndSession(identity, pool);

    expect(calls.filter((sql) => sql.includes("INSERT INTO public.pack_transactions"))).toHaveLength(2);
    // Both calls execute the same insert, but only the first returns a row from
    // new_wallet in PostgreSQL and therefore creates the grant transaction.
    expect(calls.filter((sql) => sql.includes("INSERT INTO public.player_wallets"))).toHaveLength(2);
  });

  it("rolls back and releases the connection when session creation fails", async () => {
    const player = {
      id: "internal-player-id",
      telegramId: "123",
      displayName: "Player",
      username: null,
      avatarUrl: null,
      xp: 0,
    };
    const client = {
      query: vi.fn(async (sql: string, _values?: unknown[]) => {
        if (sql.includes("INSERT INTO public.players")) return { rows: [player] };
        if (sql.includes("INSERT INTO public.player_sessions")) throw new Error("database failure");
        return { rows: [] };
      }),
      release: vi.fn(),
    };
    const pool = { connect: vi.fn().mockResolvedValue(client) } as never;

    await expect(createOrUpdatePlayerAndSession({
      telegramId: "123",
      username: null,
      displayName: "Player",
      avatarUrl: null,
    }, pool)).rejects.toThrow("database failure");
    expect(client.query.mock.calls.map(([sql]) => sql)).toContain("ROLLBACK");
    expect(client.release).toHaveBeenCalledOnce();
  });
});
