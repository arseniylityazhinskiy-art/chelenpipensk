import "server-only";

/**
 * Максимальный размер JSON-тела для игровых API.
 * Клиентские запросы содержат один идентификатор (UUID или cardId) — 2 000 байт
 * хватает с большим запасом, а всё, что больше, не является легитимным запросом.
 */
export const JSON_BODY_LIMIT_BYTES = 2_000;

export type JsonBodyResult =
  | { ok: true; body: unknown }
  | { ok: false; status: 400 | 413 | 415; error: string };

type LimitedTextResult =
  | { ok: true; text: string }
  | { ok: false; status: 400 | 413 };

/**
 * Читает тело потоком и прерывает чтение, как только превышен лимит.
 * Такой способ не требует буферизовать всё тело целиком и не зависит от
 * наличия (и честности) заголовка Content-Length.
 */
async function readLimitedText(request: Request, limitBytes: number): Promise<LimitedTextResult> {
  if (!request.body) return { ok: true, text: "" };

  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let received = 0;
  let text = "";

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value.byteLength;
      if (received > limitBytes) {
        await reader.cancel().catch(() => {});
        return { ok: false, status: 413 };
      }
      text += decoder.decode(value, { stream: true });
    }

    text += decoder.decode();
    return { ok: true, text };
  } catch {
    return { ok: false, status: 400 };
  }
}

/**
 * Разбирает JSON-тело запроса с проверкой типа содержимого и размера.
 * Возвращает готовый ответ об ошибке вместо исключения, чтобы маршруты
 * не дублировали одинаковые проверки.
 */
export async function readJsonBody(
  request: Request,
  limitBytes: number = JSON_BODY_LIMIT_BYTES,
): Promise<JsonBodyResult> {
  const contentType = request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  if (contentType !== "application/json") {
    return { ok: false, status: 415, error: "Expected a JSON request." };
  }

  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > limitBytes) {
    return { ok: false, status: 413, error: "Request body is too large." };
  }

  const limited = await readLimitedText(request, limitBytes);
  if (!limited.ok) {
    return limited.status === 413
      ? { ok: false, status: 413, error: "Request body is too large." }
      : { ok: false, status: 400, error: "Invalid request body." };
  }

  try {
    return { ok: true, body: JSON.parse(limited.text) as unknown };
  } catch {
    return { ok: false, status: 400, error: "Invalid request body." };
  }
}

/** Тело запроса должно быть обычным объектом: не null, не массив, не примитив. */
export function isJsonObject(body: unknown): body is Record<string, unknown> {
  return typeof body === "object" && body !== null && !Array.isArray(body);
}
