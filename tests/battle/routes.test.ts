import { GET as getOpponents } from "@/app/api/battle/opponents/route";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/session", () => ({ getCurrentPlayer: vi.fn() }));
vi.mock("@/lib/auth/origin", () => ({ hasTrustedOrigin: vi.fn() }));
vi.mock("@/lib/db", () => ({ getPool: vi.fn(() => ({ query: vi.fn() })) }));
vi.mock("@/lib/battle/service", () => {
  class BattleError extends Error {
    code: string;
    details: Record<string, unknown>;
    constructor(code: string, details: Record<string, unknown> = {}) {
      super(code);
      this.name = "BattleError";
      this.code = code;
      this.details = details;
    }
  }
  return {
    BattleError,
    createBattle: vi.fn(),
    currentBattle: vi.fn(),
    loadBattle: vi.fn(),
    joinBattle: vi.fn(),
    submitMove: vi.fn(),
    resignBattle: vi.fn(),
    listBattleHistory: vi.fn(),
    battleStats: vi.fn(),
  };
});

import { getCurrentPlayer } from "@/lib/auth/session";
import { hasTrustedOrigin } from "@/lib/auth/origin";
import {
  BattleError,
  battleStats,
  createBattle,
  currentBattle,
  joinBattle,
  listBattleHistory,
  loadBattle,
  resignBattle,
  submitMove,
} from "@/lib/battle/service";
import { GET as getCurrent, POST as postCreate } from "@/app/api/battle/route";
import { GET as getById } from "@/app/api/battle/[id]/route";
import { POST as postMove } from "@/app/api/battle/[id]/move/route";
import { POST as postJoin } from "@/app/api/battle/[id]/join/route";
import { POST as postResign } from "@/app/api/battle/[id]/resign/route";
import { POST as postAutoJoin } from "@/app/api/battle/join/route";
import { GET as getHistory } from "@/app/api/battle/history/route";
import { GET as getStats } from "@/app/api/battle/stats/route";

/**
 * Маршруты боёв: проверки Origin, сессии, тела запроса и перевод игровых
 * ошибок в HTTP. Игровая логика живёт в сервисе и покрыта интеграционными
 * тестами, поэтому здесь сервис замокан — важно, что маршрут сам ничего не
 * считает и не принимает решения за игрока.
 */

const player = {
  id: "11111111-1111-4111-8111-111111111111",
  telegramId: "42",
  displayName: "Player",
  username: null,
  avatarUrl: null,
  xp: 0,
};

const battleId = "22222222-2222-4222-8222-222222222222";
const payload = { battle: { id: battleId, status: "active" } } as never;

const origin = "https://game.example";

function post(path: string, body: unknown, headers: Record<string, string> = {}): Request {
  return new Request(`${origin}${path}`, {
    method: "POST",
    headers: { origin, "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

function context(id = battleId) {
  return { params: Promise.resolve({ id }) };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(hasTrustedOrigin).mockReturnValue(true);
  vi.mocked(getCurrentPlayer).mockResolvedValue(player);
  vi.mocked(currentBattle).mockResolvedValue(payload);
  vi.mocked(createBattle).mockResolvedValue(payload);
  vi.mocked(loadBattle).mockResolvedValue(payload);
  vi.mocked(joinBattle).mockResolvedValue(payload);
  vi.mocked(submitMove).mockResolvedValue(payload);
  vi.mocked(resignBattle).mockResolvedValue(payload);
  vi.mocked(listBattleHistory).mockResolvedValue([]);
});

describe("POST /api/battle", () => {
  it("требует доверенный Origin и сессию", async () => {
    vi.mocked(hasTrustedOrigin).mockReturnValue(false);
    const forbidden = await postCreate(post("/api/battle", { mode: "pve", cards: [] }));
    expect(forbidden.status).toBe(403);
    expect(createBattle).not.toHaveBeenCalled();

    vi.mocked(hasTrustedOrigin).mockReturnValue(true);
    vi.mocked(getCurrentPlayer).mockResolvedValue(null);
    const unauthorized = await postCreate(post("/api/battle", { mode: "pve", cards: [] }));
    expect(unauthorized.status).toBe(401);
    expect(createBattle).not.toHaveBeenCalled();
  });

  it("отклоняет тело без JSON и слишком большой запрос", async () => {
    const wrongType = new Request(`${origin}/api/battle`, {
      method: "POST",
      headers: { origin, "content-type": "text/plain" },
      body: "mode=pve",
    });
    expect((await postCreate(wrongType)).status).toBe(415);

    const tooLarge = new Request(`${origin}/api/battle`, {
      method: "POST",
      headers: { origin, "content-type": "application/json" },
      body: JSON.stringify({ mode: "pve", cards: ["C001", "C006", "C011"], padding: "x".repeat(4000) }),
    });
    expect((await postCreate(tooLarge)).status).toBe(413);
    expect(createBattle).not.toHaveBeenCalled();
  });

  it("создаёт бой и отвечает 201, повтор — 200", async () => {
    const created = await postCreate(post("/api/battle", { mode: "pve", cards: ["C001", "C006", "C011"] }));
    expect(created.status).toBe(201);
    expect(created.headers.get("cache-control")).toBe("no-store");
    expect(createBattle).toHaveBeenCalledWith(player, { mode: "pve", cards: ["C001", "C006", "C011"] });

    vi.mocked(createBattle).mockResolvedValue({ battle: { id: battleId }, replayed: true } as never);
    const replayed = await postCreate(post("/api/battle", { mode: "pve", cards: ["C001", "C006", "C011"] }));
    expect(replayed.status).toBe(200);
    expect((await replayed.json()) as { replayed?: boolean }).toMatchObject({ replayed: true });
  });

  it("переводит игровые ошибки в HTTP-коды", async () => {
    vi.mocked(createBattle).mockRejectedValue(new BattleError("invalid-team", { reason: "не из колоды" }));
    const invalid = await postCreate(post("/api/battle", { mode: "pve", cards: ["C001", "C006", "C011"] }));
    expect(invalid.status).toBe(400);
    expect(await invalid.json()).toMatchObject({ code: "invalid-team", reason: "не из колоды" });

    vi.mocked(createBattle).mockRejectedValue(new Error("boom"));
    const broken = await postCreate(post("/api/battle", { mode: "pve", cards: ["C001", "C006", "C011"] }));
    expect(broken.status).toBe(500);
    expect(await broken.json()).toEqual({ error: "Battle is temporarily unavailable." });
  });
});

describe("GET /api/battle и /api/battle/[id]", () => {
  it("отдаёт текущий бой и состояние по идентификатору", async () => {
    const current = await getCurrent();
    expect(current.status).toBe(200);
    expect(await current.json()).toMatchObject({ battle: { id: battleId } });

    vi.mocked(currentBattle).mockResolvedValue(null);
    const empty = await getCurrent();
    expect(await empty.json()).toEqual({ battle: null });

    const byId = await getById(new Request(`${origin}/api/battle/${battleId}`), context());
    expect(byId.status).toBe(200);
    expect(loadBattle).toHaveBeenCalledWith(expect.anything(), player.id, battleId);
  });

  it("не раскрывает детали при неизвестной партии", async () => {
    vi.mocked(loadBattle).mockRejectedValue(new BattleError("not-a-participant"));
    const response = await getById(new Request(`${origin}/api/battle/${battleId}`), context());
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ code: "not-a-participant" });
  });
});

describe("POST /api/battle/[id]/move", () => {
  it("передаёт только намерение игрока", async () => {
    const body = {
      turn: 3,
      action: { kind: "ability", target: "1-1" },
      requestId: "33333333-3333-4333-8333-333333333333",
      damage: 9999,
      seed: "x",
    };

    const response = await postMove(post(`/api/battle/${battleId}/move`, body), context());

    expect(response.status).toBe(200);
    expect(submitMove).toHaveBeenCalledWith(player, battleId, {
      turn: 3,
      action: { kind: "ability", target: "1-1" },
      requestId: "33333333-3333-4333-8333-333333333333",
    });
  });

  it("требует Origin и сессию", async () => {
    vi.mocked(hasTrustedOrigin).mockReturnValue(false);
    expect((await postMove(post(`/api/battle/${battleId}/move`, { turn: 0 }), context())).status).toBe(403);

    vi.mocked(hasTrustedOrigin).mockReturnValue(true);
    vi.mocked(getCurrentPlayer).mockResolvedValue(null);
    expect((await postMove(post(`/api/battle/${battleId}/move`, { turn: 0 }), context())).status).toBe(401);
    expect(submitMove).not.toHaveBeenCalled();
  });

  it("объясняет устаревший ход и чужую очередь", async () => {
    vi.mocked(submitMove).mockRejectedValue(new BattleError("stale-turn", { turnNo: 5 }));
    const stale = await postMove(post(`/api/battle/${battleId}/move`, { turn: 2 }), context());
    expect(stale.status).toBe(409);
    expect(await stale.json()).toMatchObject({ code: "stale-turn", turnNo: 5 });

    vi.mocked(submitMove).mockRejectedValue(new BattleError("not-your-turn"));
    const foreign = await postMove(post(`/api/battle/${battleId}/move`, { turn: 2 }), context());
    expect(foreign.status).toBe(409);
    expect(await foreign.json()).toMatchObject({ code: "not-your-turn" });
  });
});

describe("PvP-маршруты", () => {
  it("присоединение по идентификатору и автоподбор", async () => {
    const body = { cards: ["C016", "C021", "C026"] };

    await postJoin(post(`/api/battle/${battleId}/join`, body), context());
    expect(joinBattle).toHaveBeenCalledWith(player, { cards: body.cards, sessionId: battleId });

    await postAutoJoin(post("/api/battle/join", body));
    expect(joinBattle).toHaveBeenLastCalledWith(player, { cards: body.cards });

    vi.mocked(joinBattle).mockRejectedValue(new BattleError("no-waiting-battle"));
    const empty = await postAutoJoin(post("/api/battle/join", body));
    expect(empty.status).toBe(404);
  });

  it("отказ от боя и история", async () => {
    const resigned = await postResign(post(`/api/battle/${battleId}/resign`, {}), context());
    expect(resigned.status).toBe(200);
    expect(resignBattle).toHaveBeenCalledWith(player, battleId);

    vi.mocked(resignBattle).mockRejectedValue(new BattleError("finished"));
    expect((await postResign(post(`/api/battle/${battleId}/resign`, {}), context())).status).toBe(409);

    vi.mocked(listBattleHistory).mockResolvedValue([{ id: battleId }] as never);
    const history = await getHistory();
    expect(history.status).toBe(200);
    expect(await history.json()).toMatchObject({ battles: [{ id: battleId }] });
  });
});

describe("GET /api/battle/stats", () => {
  it("отдаёт сводку игрока без кэширования", async () => {
    vi.mocked(getCurrentPlayer).mockResolvedValue(player as never);
    vi.mocked(battleStats).mockResolvedValue({
      xp: 40,
      xpToday: 40,
      levelPacks: 0,
      battles: { total: 2, wins: 1, losses: 1, draws: 0, pve: 1, pvp: 1, unfinished: 0 },
    });

    const response = await getStats();

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const body = (await response.json()) as { battles: { total: number } };
    expect(body.battles.total).toBe(2);
    expect(vi.mocked(battleStats)).toHaveBeenCalledWith(player.id, expect.anything());
  });

  it("не отдаёт сводку без сессии", async () => {
    vi.mocked(getCurrentPlayer).mockResolvedValue(null);

    const response = await getStats();

    expect(response.status).toBe(401);
    expect(vi.mocked(battleStats)).not.toHaveBeenCalled();
  });

  it("не раскрывает детали внутренней ошибки", async () => {
    vi.mocked(getCurrentPlayer).mockResolvedValue(player as never);
    vi.mocked(battleStats).mockRejectedValue(new Error("secret database detail"));

    const response = await getStats();
    const body = (await response.json()) as { error: string };

    expect(response.status).toBe(500);
    expect(body.error).not.toContain("secret");
  });
});

it("opponents require a session and reject invalid pagination or match keys",async()=>{
  const read=(query:string)=>getOpponents(new Request(origin+"/api/battle/opponents?"+query));
  expect((await read("page=-1")).status).toBe(400);
  expect((await read("match=invalid")).status).toBe(400);
  vi.mocked(getCurrentPlayer).mockResolvedValue(null);
  expect((await read("")).status).toBe(401);
});
