import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { JSON_BODY_LIMIT_BYTES, isJsonObject, readJsonBody } from "@/lib/http/json-body";

function jsonRequest(body: string, headers: Record<string, string> = {}) {
  return new Request("https://game.example/api/game/packs/open", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body,
  });
}

describe("readJsonBody", () => {
  it("разбирает корректный JSON-объект", async () => {
    const result = await readJsonBody(jsonRequest(JSON.stringify({ requestId: "abc" })));

    expect(result).toEqual({ ok: true, body: { requestId: "abc" } });
  });

  it("отклоняет запрос без JSON content-type", async () => {
    const withoutType = new Request("https://game.example/api/game/packs/open", {
      method: "POST",
      body: "{}",
    });
    const textType = new Request("https://game.example/api/game/packs/open", {
      method: "POST",
      headers: { "content-type": "text/plain" },
      body: "{}",
    });

    expect(await readJsonBody(withoutType)).toEqual({
      ok: false,
      status: 415,
      error: "Expected a JSON request.",
    });
    expect(await readJsonBody(textType)).toMatchObject({ status: 415 });
  });

  it("принимает content-type с параметрами", async () => {
    const request = jsonRequest("{}", { "content-type": "application/json; charset=utf-8" });

    expect(await readJsonBody(request)).toEqual({ ok: true, body: {} });
  });

  it("отклоняет тело по заголовку Content-Length", async () => {
    const request = jsonRequest("{}", { "content-length": String(JSON_BODY_LIMIT_BYTES + 1) });

    expect(await readJsonBody(request)).toEqual({
      ok: false,
      status: 413,
      error: "Request body is too large.",
    });
  });

  it("отклоняет тело без Content-Length, если оно больше лимита", async () => {
    const oversized = JSON.stringify({ requestId: "x".repeat(JSON_BODY_LIMIT_BYTES) });

    expect(await readJsonBody(jsonRequest(oversized))).toMatchObject({ status: 413 });
  });

  it("считает размер в байтах, а не в символах", async () => {
    // Кириллица занимает по два байта: длина строки меньше лимита, размер — больше.
    const payload = JSON.stringify({ cardId: "я".repeat(JSON_BODY_LIMIT_BYTES - 10) });

    expect(payload.length).toBeLessThanOrEqual(JSON_BODY_LIMIT_BYTES + 20);
    expect(await readJsonBody(jsonRequest(payload))).toMatchObject({ status: 413 });
  });

  it("уважает собственный лимит маршрута", async () => {
    expect(await readJsonBody(jsonRequest(JSON.stringify({ a: 1 })), 5)).toMatchObject({
      status: 413,
    });
    expect(await readJsonBody(jsonRequest('{"a":1}'), 7)).toEqual({ ok: true, body: { a: 1 } });
  });

  it("возвращает 400 для битого JSON и пустого тела", async () => {
    expect(await readJsonBody(jsonRequest("{oops"))).toEqual({
      ok: false,
      status: 400,
      error: "Invalid request body.",
    });

    const empty = new Request("https://game.example/api/game/packs/open", {
      method: "POST",
      headers: { "content-type": "application/json" },
    });
    expect(await readJsonBody(empty)).toMatchObject({ status: 400 });
  });
});

describe("isJsonObject", () => {
  it("пропускает только обычные объекты", () => {
    expect(isJsonObject({ requestId: "abc" })).toBe(true);
    expect(isJsonObject({})).toBe(true);
    expect(isJsonObject([])).toBe(false);
    expect(isJsonObject(null)).toBe(false);
    expect(isJsonObject("string")).toBe(false);
    expect(isJsonObject(42)).toBe(false);
  });
});
