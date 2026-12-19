import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  cookies: vi.fn(),
  createOrUpdatePlayerAndSession: vi.fn(),
  getCurrentPlayer: vi.fn(),
  revokeSessionToken: vi.fn(),
  checkAuthRateLimit: vi.fn(),
  getPool: vi.fn(),
}));

vi.mock("next/headers", () => ({ cookies: mocks.cookies }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({ getPool: mocks.getPool }));
vi.mock("@/lib/auth/player", () => ({
  createOrUpdatePlayerAndSession: mocks.createOrUpdatePlayerAndSession,
}));
vi.mock("@/lib/auth/session", () => ({
  getSessionCookieName: () => "nashi_ludi_session",
  getSessionCookieOptions: () => ({
    httpOnly: true,
    secure: false,
    sameSite: "lax",
    path: "/",
    maxAge: 2_592_000,
  }),
  getCurrentPlayer: mocks.getCurrentPlayer,
  revokeSessionToken: mocks.revokeSessionToken,
}));
vi.mock("@/lib/auth/rate-limit", () => ({
  checkAuthRateLimit: mocks.checkAuthRateLimit,
}));

import { POST as telegramLogin } from "@/app/api/auth/telegram/route";
import { GET as currentPlayer } from "@/app/api/auth/me/route";
import { POST as logout } from "@/app/api/auth/logout/route";
import { createHmac } from "node:crypto";

const cookieStore = {
  get: vi.fn(),
  set: vi.fn(),
};

function makeInitData(authDate = Math.floor(Date.now() / 1000), botToken = "unit-test-bot-token"): string {
  const values = {
    auth_date: String(authDate),
    user: JSON.stringify({ id: 123456, first_name: "Telegram", username: "tg_user" }),
  };
  const checkString = Object.entries(values)
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
  const secret = createHmac("sha256", "WebAppData").update(botToken).digest();
  const hash = createHmac("sha256", secret).update(checkString).digest("hex");
  return new URLSearchParams({ ...values, hash }).toString();
}

function makeLoginRequest(initData: string, origin = "http://localhost:3000", ip = "192.0.2.90") {
  return new Request("http://localhost:3000/api/auth/telegram", {
    method: "POST",
    headers: {
      origin,
      "x-real-ip": ip,
      "content-type": "application/json",
    },
    body: JSON.stringify({ initData }),
  });
}

describe("Telegram authentication API routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.TELEGRAM_BOT_TOKEN = "unit-test-bot-token";
    process.env.APP_ORIGIN = "http://localhost:3000";
    vi.stubEnv("NODE_ENV", "test");
    mocks.cookies.mockResolvedValue(cookieStore);
    mocks.getPool.mockReturnValue({});
    mocks.checkAuthRateLimit.mockResolvedValue({ allowed: true });
    cookieStore.get.mockReturnValue(undefined);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("sets the protected session cookie and returns only public player fields", async () => {
    mocks.createOrUpdatePlayerAndSession.mockResolvedValue({
      player: {
        id: "internal-id",
        telegramId: "123456",
        displayName: "Telegram User",
        username: "tg_user",
        avatarUrl: null,
        xp: 0,
      },
      token: "sensitive-session-token",
      expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    });

    const response = await telegramLogin(makeLoginRequest(makeInitData()));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toEqual({
      player: { telegramId: "123456", displayName: "Telegram User", username: "tg_user", avatarUrl: null, xp: 0 },
    });
    expect(JSON.stringify(body)).not.toContain("sensitive-session-token");
    expect(JSON.stringify(body)).not.toContain("internal-id");
    expect(cookieStore.set).toHaveBeenCalledWith(
      "nashi_ludi_session",
      "sensitive-session-token",
      expect.objectContaining({ httpOnly: true, sameSite: "lax", path: "/" }),
    );
  });

  it("accepts a Telegram login request from the configured development origin", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("ALLOWED_DEV_ORIGINS", "https://dev-tunnel.example");
    mocks.createOrUpdatePlayerAndSession.mockResolvedValue({
      player: {
        id: "internal-id",
        telegramId: "123456",
        displayName: "Telegram User",
        username: "tg_user",
        avatarUrl: null,
        xp: 0,
      },
      token: "sensitive-session-token",
      expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    });

    const response = await telegramLogin(makeLoginRequest(
      makeInitData(),
      "https://dev-tunnel.example",
    ));

    expect(response.status).toBe(200);
    expect(mocks.createOrUpdatePlayerAndSession).toHaveBeenCalledOnce();
    expect(cookieStore.set).toHaveBeenCalledOnce();
  });

  it("rejects a forged signature before touching the database", async () => {
    const response = await telegramLogin(makeLoginRequest(`${makeInitData()}&forged=1`));

    expect(response.status).toBe(401);
    expect(mocks.createOrUpdatePlayerAndSession).not.toHaveBeenCalled();
    expect(cookieStore.set).not.toHaveBeenCalled();
  });

  it("returns 401 with init_data_missing when initData is absent", async () => {
    const response = await telegramLogin(makeLoginRequest(""));

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({
      error: "Telegram authentication data is required.",
      code: "init_data_missing",
    });
    expect(mocks.createOrUpdatePlayerAndSession).not.toHaveBeenCalled();
    expect(cookieStore.set).not.toHaveBeenCalled();
  });

  it("returns 401 with init_data_invalid for a broken signature", async () => {
    const response = await telegramLogin(makeLoginRequest(makeInitData(undefined, "another-bot-token")));

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({
      error: "Telegram authentication data is invalid.",
      code: "init_data_invalid",
    });
    expect(mocks.createOrUpdatePlayerAndSession).not.toHaveBeenCalled();
  });

  it("returns 401 with init_data_expired for stale but correctly signed data", async () => {
    const staleAuthDate = Math.floor(Date.now() / 1000) - 400;
    const response = await telegramLogin(makeLoginRequest(makeInitData(staleAuthDate)));

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({
      error: "Telegram authentication data is expired.",
      code: "init_data_expired",
    });
    expect(mocks.createOrUpdatePlayerAndSession).not.toHaveBeenCalled();
  });

  it("does not reveal tokens, signatures or verification details in error responses", async () => {
    const responses = [
      await telegramLogin(makeLoginRequest("")),
      await telegramLogin(makeLoginRequest(makeInitData(undefined, "another-bot-token"))),
      await telegramLogin(makeLoginRequest(makeInitData(Math.floor(Date.now() / 1000) - 400))),
    ];

    for (const response of responses) {
      const body = await response.text();
      expect(body).not.toContain("unit-test-bot-token");
      expect(body).not.toContain("another-bot-token");
      expect(body).not.toContain("hash");
      expect(body).not.toContain("signature");
      expect(body).not.toContain("auth_date");
      expect(response.headers.get("Cache-Control")).toBe("no-store");
    }
  });

  it("returns 503 when the server configuration is missing", async () => {
    delete process.env.TELEGRAM_BOT_TOKEN;

    const response = await telegramLogin(makeLoginRequest(makeInitData()));
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({ error: "Telegram authentication is not configured." });
    expect(JSON.stringify(body)).not.toContain("unit-test-bot-token");
    expect(mocks.checkAuthRateLimit).not.toHaveBeenCalled();
    expect(mocks.createOrUpdatePlayerAndSession).not.toHaveBeenCalled();
  });

  it("applies a second rate limit keyed by the verified Telegram ID", async () => {
    mocks.createOrUpdatePlayerAndSession.mockResolvedValue({
      player: { id: "internal-id", telegramId: "123456", displayName: "Telegram User", username: null, avatarUrl: null, xp: 0 },
      token: "sensitive-session-token",
      expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    });

    const response = await telegramLogin(makeLoginRequest(makeInitData()));

    expect(response.status).toBe(200);
    expect(mocks.checkAuthRateLimit).toHaveBeenNthCalledWith(1, {}, expect.any(Request), "unit-test-bot-token");
    expect(mocks.checkAuthRateLimit).toHaveBeenNthCalledWith(2, {}, expect.any(Request), "unit-test-bot-token", "123456");
  });

  it("does not create a session when the verified Telegram ID limit is reached", async () => {
    mocks.checkAuthRateLimit
      .mockResolvedValueOnce({ allowed: true })
      .mockResolvedValueOnce({ allowed: false, retryAfterSeconds: 30 });

    const response = await telegramLogin(makeLoginRequest(makeInitData()));

    expect(response.status).toBe(429);
    expect(mocks.createOrUpdatePlayerAndSession).not.toHaveBeenCalled();
    expect(cookieStore.set).not.toHaveBeenCalled();
  });

  it("rejects cross-origin login and malformed request bodies", async () => {
    const crossOrigin = await telegramLogin(makeLoginRequest(makeInitData(), "https://attacker.example"));
    const invalidBody = await telegramLogin(new Request("http://localhost:3000/api/auth/telegram", {
      method: "POST",
      headers: { origin: "http://localhost:3000", "content-type": "application/json" },
      body: "not-json",
    }));

    expect(crossOrigin.status).toBe(403);
    expect(invalidBody.status).toBe(400);
  });

  it("returns 429 with Retry-After when the rate limit is reached", async () => {
    mocks.checkAuthRateLimit.mockResolvedValue({ allowed: false, retryAfterSeconds: 42 });

    const response = await telegramLogin(makeLoginRequest(makeInitData(), undefined, "192.0.2.92"));

    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("42");
    expect(mocks.createOrUpdatePlayerAndSession).not.toHaveBeenCalled();
  });

  it("does not reveal internal details when rate-limit storage is unavailable", async () => {
    mocks.checkAuthRateLimit.mockRejectedValue(new Error("private database details"));

    const response = await telegramLogin(makeLoginRequest(makeInitData(), undefined, "192.0.2.93"));
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(JSON.stringify(body)).not.toContain("private database details");
  });

  it("returns generic errors when player persistence fails", async () => {
    mocks.createOrUpdatePlayerAndSession.mockRejectedValue(new Error("private database details"));

    const response = await telegramLogin(makeLoginRequest(makeInitData(), undefined, "192.0.2.91"));
    const body = await response.json();

    expect(response.status).toBe(500);
    expect(JSON.stringify(body)).not.toContain("private database details");
  });

  it("returns only the current public profile or an unauthorized response", async () => {
    mocks.getCurrentPlayer.mockResolvedValue({
      id: "internal-id",
      telegramId: "123456",
      displayName: "Current Player",
      username: null,
      avatarUrl: null,
      xp: 12,
    });

    const authenticated = await currentPlayer();
    const authenticatedBody = await authenticated.json();
    expect(authenticated.status).toBe(200);
    expect(authenticatedBody).toEqual({
      player: { telegramId: "123456", displayName: "Current Player", username: null, avatarUrl: null, xp: 12 },
    });

    mocks.getCurrentPlayer.mockResolvedValue(null);
    const unauthenticated = await currentPlayer();
    expect(unauthenticated.status).toBe(401);
  });

  it("revokes the current session and clears its cookie on logout", async () => {
    cookieStore.get.mockReturnValue({ value: "valid-token" });

    const response = await logout(new Request("http://localhost:3000/api/auth/logout", {
      method: "POST",
      headers: { origin: "http://localhost:3000" },
    }));

    expect(response.status).toBe(200);
    expect(mocks.revokeSessionToken).toHaveBeenCalledWith({}, "valid-token");
    expect(cookieStore.set).toHaveBeenCalledWith(
      "nashi_ludi_session",
      "",
      expect.objectContaining({ maxAge: 0, expires: new Date(0) }),
    );
  });
});
