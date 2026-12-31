/**
 * Тонкие обёртки над боевым API для интерфейса.
 *
 * Задача слоя — одинаково разбирать ответы и ошибки: интерфейс получает либо
 * данные, либо готовое к показу сообщение (`battleErrorInfo`). Никакой игровой
 * логики: запросы отправляют только намерение (`turn`, вид действия и цель),
 * а состояние, ОД, очередь и результат считает сервер.
 */
import { battleErrorInfo, type BattleErrorDetails, type BattleErrorInfo } from "./errors";
import type {
  BattleIntent,
  BattleHistoryEntry,
  BattleMode,
  BattlePayload,
  BattleStats,
  BattleView,
} from "./types";

export type ApiFailure = {
  /** `undefined` — сеть или таймаут; `null` — сервер без машинного кода. */
  code: string | null | undefined;
  status: number;
  info: BattleErrorInfo;
  details: BattleErrorDetails;
};

export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: ApiFailure };

const NO_STORE: RequestInit = { credentials: "same-origin", cache: "no-store" };

function failure(code: string | null | undefined, status: number, details: BattleErrorDetails = {}): ApiFailure {
  return { code, status, details, info: battleErrorInfo(code, status, details) };
}

async function request<T>(path: string, init: RequestInit = {}): Promise<ApiResult<T>> {
  let response: Response;
  try {
    response = await fetch(path, { ...NO_STORE, ...init });
  } catch {
    return { ok: false, error: failure(undefined, 0) };
  }

  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }

  if (!response.ok) {
    const record = (body ?? {}) as Record<string, unknown>;
    const code = typeof record.code === "string" ? record.code : null;
    const details: BattleErrorDetails = {};
    if (typeof record.reason === "string") details.reason = record.reason;
    if (typeof record.turnNo === "number") details.turnNo = record.turnNo;
    return { ok: false, error: failure(code, response.status, details) };
  }

  return { ok: true, data: body as T };
}

function jsonPost(body: unknown): RequestInit {
  return {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  };
}

/** UUID для `requestId`: сервер узнаёт по нему повтор действия. */
export function newRequestId(): string {
  const cryptoApi = globalThis.crypto;
  if (cryptoApi && typeof cryptoApi.randomUUID === "function") return cryptoApi.randomUUID();
  // Резерв для очень старых WebView: формат UUID v4, без криптографических претензий.
  const hex = "0123456789abcdef";
  let value = "";
  for (let index = 0; index < 32; index++) value += hex[Math.floor(Math.random() * 16)];
  return `${value.slice(0, 8)}-${value.slice(8, 12)}-4${value.slice(13, 16)}-a${value.slice(17, 20)}-${value.slice(20, 32)}`;
}

// Bound both fetch and body consumption. Aborting the client does not undo
// a committed move, so the controller reconciles with GET, never a second POST.
async function battleRequest<T>(path:string, init:RequestInit = {}):Promise<ApiResult<T>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const result = await request<T>(path, {...init, signal:controller.signal});
    if (result.ok && (!result.data || typeof result.data !== "object" || !("battle" in result.data)
      || (!result.data.battle && !(path === "/api/battle" && result.data.battle === null)))) {
      return {ok:false, error:failure(undefined,0)};
    }
    return result;
  } finally {
    clearTimeout(timer);
  }
}

export function fetchCurrentBattle(): Promise<ApiResult<{ battle: BattleView | null }>> {
  return battleRequest<{ battle: BattleView | null }>("/api/battle");
}

export function fetchBattle(battleId: string): Promise<ApiResult<BattlePayload>> {
  return battleRequest<BattlePayload>(`/api/battle/${encodeURIComponent(battleId)}`);
}

export function createBattle(mode: BattleMode, cards: string[], isPrivate = false): Promise<ApiResult<BattlePayload>> {
  return request<BattlePayload>("/api/battle", jsonPost({ mode, cards, ...(isPrivate ? { isPrivate } : {}) }));
}

/** Присоединиться к вызову: по ссылке — конкретная партия, без неё — автоподбор. */
export function joinBattle(cards: string[], battleId?: string): Promise<ApiResult<BattlePayload>> {
  const path = battleId ? `/api/battle/${encodeURIComponent(battleId)}/join` : "/api/battle/join";
  return request<BattlePayload>(path, jsonPost({ cards }));
}

export function findOpponent(cards: string[]): Promise<ApiResult<BattlePayload>> {
  return joinBattle(cards);
}

export function submitMove(
  battleId: string,
  move: BattleIntent & { turn: number; requestId?: string },
): Promise<ApiResult<BattlePayload>> {
  return battleRequest<BattlePayload>(
    `/api/battle/${encodeURIComponent(battleId)}/move`,
    jsonPost({
      turn: move.turn,
      action: {
        kind: move.kind,
        ...(move.target ? { target: move.target } : {}),
        ...(move.allyTarget ? { allyTarget: move.allyTarget } : {}),
      },
      requestId: move.requestId ?? newRequestId(),
    }),
  );
}

export function resignBattle(battleId: string, waiting = false): Promise<ApiResult<BattlePayload>> {
  return request<BattlePayload>(`/api/battle/${encodeURIComponent(battleId)}/resign${waiting ? "?waiting" : ""}`, jsonPost({}));
}

export function fetchHistory(): Promise<ApiResult<{ battles: BattleHistoryEntry[] }>> {
  return request<{ battles: BattleHistoryEntry[] }>("/api/battle/history");
}

export function fetchStats(): Promise<ApiResult<BattleStats>> {
  return request<BattleStats>("/api/battle/stats");
}
