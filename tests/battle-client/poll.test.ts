import { describe, expect, it } from "vitest";
import {
  POLL_INTERVALS_MS,
  nextPollDelay,
  pollInterval,
  pollIntervalSeconds,
  shouldPoll,
} from "@/lib/battle-client/poll";

/**
 * Политика опроса: экран не должен ни «висеть» без обновлений, ни засыпать
 * сервер запросами. PvE не опрашивается совсем — сервер доигрывает ИИ сразу.
 */
describe("политика опроса боя", () => {
  it("опрашивает только ожидание и активный PvP", () => {
    expect(shouldPoll("waiting")).toBe(true);
    expect(shouldPoll("active")).toBe(true);
    expect(shouldPoll("finished")).toBe(false);
    expect(shouldPoll("abandoned")).toBe(false);
    expect(shouldPoll("expired")).toBe(false);
    expect(shouldPoll(null)).toBe(false);
  });

  it("не тратит запросы при скрытой вкладке", () => {
    expect(shouldPoll("active", true)).toBe(false);
    expect(nextPollDelay("active", 0, true)).toBeNull();
  });

  it("даёт разные интервалы ожиданию и бою", () => {
    expect(pollInterval("waiting")).toBe(POLL_INTERVALS_MS.waiting);
    expect(pollInterval("active")).toBe(POLL_INTERVALS_MS.active);
    expect(pollInterval("finished")).toBeNull();
    expect(pollIntervalSeconds("waiting")).toBe(3);
  });

  it("растёт при ошибках и ограничен сверху", () => {
    expect(nextPollDelay("active", 0)).toBe(POLL_INTERVALS_MS.active);
    expect(nextPollDelay("active", 1)).toBe(POLL_INTERVALS_MS.active * 2);
    expect(nextPollDelay("active", 2)).toBe(POLL_INTERVALS_MS.active * 4);
    expect(nextPollDelay("active", 9)).toBe(POLL_INTERVALS_MS.maxBackoff);
    expect(nextPollDelay("waiting", 9)).toBe(POLL_INTERVALS_MS.maxBackoff);
  });

  it("не опрашивает завершённый бой даже после ошибок", () => {
    expect(nextPollDelay("finished", 3)).toBeNull();
  });
});
