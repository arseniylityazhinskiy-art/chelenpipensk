import { describe, expect, it } from "vitest";
import { checkPublicUrl, normalizePublicUrl } from "../../scripts/host/check-public-url";

type RecordedRequest = { url: string; method: string; headers: Record<string, string> };

type RouteHandler = (request: RecordedRequest) => Response | Promise<Response>;

function makeFetch(handler: RouteHandler, recorded: RecordedRequest[] = []) {
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const headers = Object.fromEntries(
      Object.entries((init?.headers ?? {}) as Record<string, string>).map(([key, value]) => [
        key.toLowerCase(),
        value,
      ]),
    );
    const request: RecordedRequest = { url, method: init?.method ?? "GET", headers };
    recorded.push(request);
    return handler(request);
  }) as typeof fetch;

  return { fetchImpl, recorded };
}

const BASE = "https://game-host.example-tailnet.ts.net";
const pageHtml = `<html><head><title>НАШИ ЛЮДИ</title></head><body>ok</body></html>`;

function healthyServer(request: RecordedRequest): Response {
  if (request.url === `${BASE}/`) {
    return new Response(pageHtml, { status: 200, headers: { "content-type": "text/html" } });
  }
  if (request.url === `${BASE}/api/db-check`) {
    return Response.json({ ok: true, checkedAt: "2026-12-19T00:00:00.000Z" });
  }
  if (request.url === `${BASE}/api/auth/me`) {
    return Response.json({ error: "Unauthorized." }, { status: 401 });
  }
  if (request.url === `${BASE}/api/auth/logout`) {
    return Response.json({ error: "Forbidden." }, { status: 403 });
  }
  return new Response("not found", { status: 404 });
}

describe("normalizePublicUrl", () => {
  it("приводит адрес к origin", () => {
    expect(normalizePublicUrl("https://game.example.ts.net/").href).toBe(
      "https://game.example.ts.net/",
    );
    expect(normalizePublicUrl("  https://game.example.ts.net  ").href).toBe(
      "https://game.example.ts.net/",
    );
  });

  it.each([
    ["", "не задан"],
    ["не url", "не похож на URL"],
    ["https://game.example.ts.net/app", "без пути"],
    ["https://game.example.ts.net/?a=1", "параметры"],
    ["https://game.example.ts.net/#top", "параметры"],
    ["https://user:secret@game.example.ts.net", "логин и пароль"],
  ])("отклоняет %s", (value, message) => {
    expect(() => normalizePublicUrl(value)).toThrowError(new RegExp(message));
  });
});

describe("checkPublicUrl", () => {
  it("проходит все проверки на здоровом развёртывании", async () => {
    const { fetchImpl, recorded } = makeFetch(healthyServer);
    const checks = await checkPublicUrl({ publicUrl: BASE, fetchImpl });

    expect(checks).toHaveLength(7);
    expect(checks.every((check) => check.ok)).toBe(true);
    expect(checks.map((check) => check.name)).toEqual([
      "адрес использует HTTPS",
      "главная страница отвечает",
      "отдаётся интерфейс игры",
      "приложение видит базу данных",
      "закрытый API не отдаёт данные без сессии",
      "POST без Origin отклоняется",
      "POST с чужим Origin отклоняется",
    ]);
  });

  it("не отправляет cookies и заголовки авторизации", async () => {
    const { fetchImpl, recorded } = makeFetch(healthyServer);
    await checkPublicUrl({ publicUrl: BASE, fetchImpl });

    for (const request of recorded) {
      expect(request.headers).not.toHaveProperty("cookie");
      expect(request.headers).not.toHaveProperty("authorization");
    }
    const logoutRequests = recorded.filter((request) => request.url.endsWith("/api/auth/logout"));
    expect(logoutRequests).toHaveLength(2);
    expect(logoutRequests.every((request) => request.method === "POST")).toBe(true);
    expect(logoutRequests[1]?.headers.origin).toBe("https://example.invalid");
  });

  it("предупреждает об http-адресе и пропускает проверку с --allow-http", async () => {
    const { fetchImpl } = makeFetch(healthyServer);
    const httpBase = "http://127.0.0.1:3000";

    const strict = await checkPublicUrl({ publicUrl: httpBase, fetchImpl });
    expect(strict[0]).toMatchObject({ name: "адрес использует HTTPS", ok: false });

    const relaxed = await checkPublicUrl({ publicUrl: httpBase, fetchImpl, allowHttp: true });
    expect(relaxed[0]).toMatchObject({ name: "адрес использует HTTPS", ok: true });
  });

  it("сообщает об ошибке страницы и подсказывает про Funnel", async () => {
    const { fetchImpl } = makeFetch(() => new Response("bad gateway", { status: 502 }));
    const checks = await checkPublicUrl({ publicUrl: BASE, fetchImpl });

    const pageCheck = checks.find((check) => check.name === "главная страница отвечает");
    expect(pageCheck?.ok).toBe(false);
    expect(pageCheck?.detail).toContain("502");
    expect(pageCheck?.hint).toContain("200");
    expect(checks.some((check) => !check.ok)).toBe(true);
  });

  it("замечает страницу-заглушку вместо игры", async () => {
    const { fetchImpl } = makeFetch(
      (request) =>
        new Response(request.url === `${BASE}/` ? "<html><title>tunnel</title></html>" : "{}", {
          status: 200,
        }),
    );
    const checks = await checkPublicUrl({ publicUrl: BASE, fetchImpl });

    expect(checks.find((check) => check.name === "отдаётся интерфейс игры")?.ok).toBe(false);
  });

  it("сообщает о недоступной базе данных", async () => {
    const { fetchImpl } = makeFetch((request) => {
      if (request.url === `${BASE}/api/db-check`) {
        return Response.json({ ok: false, checkedAt: "2026-12-19T00:00:00.000Z" }, { status: 503 });
      }
      return healthyServer(request);
    });
    const checks = await checkPublicUrl({ publicUrl: BASE, fetchImpl });

    const databaseCheck = checks.find((check) => check.name === "приложение видит базу данных");
    expect(databaseCheck?.ok).toBe(false);
    expect(databaseCheck?.hint).toContain("PostgreSQL");
  });

  it("замечает, что закрытый API отдаёт данные без сессии", async () => {
    const { fetchImpl } = makeFetch((request) => {
      if (request.url === `${BASE}/api/auth/me`) {
        return Response.json({ player: { displayName: "не должен быть доступен" } });
      }
      return healthyServer(request);
    });
    const checks = await checkPublicUrl({ publicUrl: BASE, fetchImpl });

    expect(checks.find((check) => check.name === "закрытый API не отдаёт данные без сессии")?.ok).toBe(
      false,
    );
  });

  it("замечает отключённую проверку Origin", async () => {
    const { fetchImpl } = makeFetch((request) => {
      if (request.url === `${BASE}/api/auth/logout`) {
        return Response.json({ ok: true });
      }
      return healthyServer(request);
    });
    const checks = await checkPublicUrl({ publicUrl: BASE, fetchImpl });

    const postChecks = checks.filter((check) => check.name.startsWith("POST"));
    expect(postChecks).toHaveLength(2);
    expect(postChecks.every((check) => check.ok === false)).toBe(true);
    expect(postChecks[0]?.hint).toContain("APP_ORIGIN");
  });

  it("не падает, если адрес вообще не отвечает", async () => {
    const { fetchImpl } = makeFetch(() => {
      throw new Error("fetch failed");
    });
    const checks = await checkPublicUrl({ publicUrl: BASE, fetchImpl });

    expect(checks).toHaveLength(2);
    expect(checks[1]).toMatchObject({ name: "главная страница отвечает", ok: false });
    expect(checks[1]?.detail).toContain("fetch failed");
  });
});
