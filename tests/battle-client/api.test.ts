import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createBattle,
  fetchStats,
  findOpponent,
  joinBattle,
  newRequestId,
  submitMove,
} from "@/lib/battle-client/api";

/**
 * Обёртки API: контракт с сервером.
 *
 * Проверяем главное для безопасности и UX: клиент отправляет только намерение,
 * ошибки превращаются в готовые к показу сообщения, а сеть не роняет экран.
 */
function mockFetch(response: Response | Error) {
  const spy = vi.fn(async () => {
    if (response instanceof Error) throw response;
    return response;
  });
  vi.stubGlobal("fetch", spy);
  return spy;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("запросы боевого API", () => {
  it("отправляет только намерение и requestId", async () => {
    const spy = mockFetch(Response.json({ battle: { id: "b" } }));

    await submitMove("battle-1", { turn: 3, kind: "ability", target: "1-1", requestId: "req-1" });

    const [, init] = spy.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toEqual({
      turn: 3,
      action: { kind: "ability", target: "1-1" },
      requestId: "req-1",
    });
    expect(init.method).toBe("POST");
    expect(init.credentials).toBe("same-origin");
  });

  it("не отправляет цель, если её нет, и сам генерирует requestId", async () => {
    const spy = mockFetch(Response.json({ battle: { id: "b" } }));

    await submitMove("battle-1", { turn: 1, kind: "pass" });

    const [, init] = spy.mock.calls[0] as unknown as [string, RequestInit];
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(body.action).toEqual({ kind: "pass" });
    expect(String(body.requestId)).toMatch(/^[0-9a-f-]{36}$/i);
  });

  it("создаёт бой выбранного режима и состава", async () => {
    const spy = mockFetch(Response.json({ battle: { id: "b" } }, { status: 201 }));

    const result = await createBattle("pvp", ["C001", "C016", "C021"]);

    expect(result.ok).toBe(true);
    const [url, init] = spy.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/battle");
    expect(JSON.parse(String(init.body))).toEqual({ mode: "pvp", cards: ["C001", "C016", "C021"] });
  });

  it("присоединяется к конкретной партии или к автоподбору", async () => {
    const spy = mockFetch(Response.json({ battle: { id: "b" } }));

    await joinBattle(["C001"], "11111111-1111-4111-8111-111111111111");
    await findOpponent(["C001"]);

    const urls = spy.mock.calls.map((call) => (call as unknown as [string])[0]);
    expect(urls[0]).toBe("/api/battle/11111111-1111-4111-8111-111111111111/join");
    expect(urls[1]).toBe("/api/battle/join");
  });

  it("превращает ошибку сервера в сообщение с кодом", async () => {
    mockFetch(Response.json({ error: "conflict", code: "in-progress" }, { status: 409 }));

    const result = await createBattle("pve", ["C001", "C016", "C021"]);

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("ожидалась ошибка");
    expect(result.error.code).toBe("in-progress");
    expect(result.error.status).toBe(409);
    expect(result.error.info.message).toContain("незавершённый");
    expect(result.error.info.refresh).toBe(true);
  });

  it("передаёт reason сервера в подсказку", async () => {
    mockFetch(Response.json({ code: "invalid-team", reason: "карты должны быть в колоде игрока" }, { status: 400 }));

    const result = await joinBattle(["C001"]);

    if (result.ok) throw new Error("ожидалась ошибка");
    expect(result.error.details.reason).toBe("карты должны быть в колоде игрока");
    expect(result.error.info.hint).toBe("карты должны быть в колоде игрока");
  });

  it("не падает на сетевой ошибке и на ответе без JSON", async () => {
    mockFetch(new Error("network"));
    const network = await fetchStats();
    if (network.ok) throw new Error("ожидалась ошибка");
    expect(network.error.status).toBe(0);
    expect(network.error.info.retryable).toBe(true);

    mockFetch(new Response("не json", { status: 502 }));
    const broken = await fetchStats();
    if (broken.ok) throw new Error("ожидалась ошибка");
    expect(broken.error.code).toBeNull();
    expect(broken.error.info.retryable).toBe(true);
  });

  it("возвращает данные сводки без изменений", async () => {
    const stats = {
      xp: 30,
      xpToday: 30,
      levelPacks: 0,
      battles: { total: 1, wins: 1, losses: 0, draws: 0, pve: 1, pvp: 0, unfinished: 0 },
    };
    mockFetch(Response.json(stats));

    const result = await fetchStats();

    expect(result.ok && result.data).toEqual(stats);
  });

  it("генерирует UUID для повтора действия", () => {
    expect(newRequestId()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
    expect(newRequestId()).not.toBe(newRequestId());
  });
});

it("C065: передаёт обе цели одним запросом", async () => {
  const spy = mockFetch(Response.json({ battle: { id: "b" } }));
  const action = { kind: "ability", target: "1-2", allyTarget: "0-0" } as const;
  await submitMove("b", { ...action, turn: 7, requestId: "req" });
  expect(spy).toHaveBeenCalledTimes(1);
  const [, init] = spy.mock.calls[0] as unknown as [string, RequestInit];
  expect(JSON.parse(String(init.body))).toEqual({ turn: 7, requestId: "req", action });
});

it("не считает пустой ответ подтверждением хода", async () => {
  const spy = mockFetch(new Response("", {status:200}));
  const result = await submitMove("battle", {turn:1,kind:"attack",target:"1-0"});
  expect(result.ok).toBe(false);
  expect(spy).toHaveBeenCalledTimes(1);
});

it("прерывает зависший запрос без второго POST", async () => {
  vi.useFakeTimers();
  try {
    const fetcher = vi.fn((_path:string, init:RequestInit) => new Promise<Response>((_,reject) => {
      init.signal?.addEventListener("abort",()=>reject(new Error("timeout")));
    }));
    vi.stubGlobal("fetch",fetcher);
    const result = submitMove("battle", {turn:3,kind:"defend"});
    await vi.advanceTimersByTimeAsync(12_001);
    expect((await result).ok).toBe(false);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    vi.useRealTimers();
  }
});
