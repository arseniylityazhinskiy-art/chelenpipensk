import { describe, expect, it } from "vitest";
import {
  addToRosterProblem,
  emptySlots,
  isRosterReady,
  rosterProblem,
  TEAM_SIZE,
  toggleRosterCard,
} from "@/lib/battle-client/roster";

/**
 * Состав на бой v1.1: три карты и не больше двух версий персонажа.
 * Принадлежность карт колоде проверяет сервер.
 */

const antonV1 = { id: "C001", characterId: "anton" };
const antonV2 = { id: "C002", characterId: "anton" };
const antonV3 = { id: "C003", characterId: "anton" };
const boris = { id: "C005", characterId: "boris" };

describe("состав на бой", () => {
  it("набирает ровно три карты", () => {
    expect(rosterProblem([antonV1, boris])).toContain("3");
    expect(isRosterReady([antonV1, boris, { id: "C010", characterId: "vera" }])).toBe(true);
    expect(emptySlots([antonV1])).toBe(2);
    expect(TEAM_SIZE).toBe(3);
  });

  it("разрешает две версии персонажа, но не три", () => {
    expect(rosterProblem([antonV1, antonV2, boris])).toBeNull();
    expect(addToRosterProblem([antonV1, antonV2], antonV3)).toContain("версий");
    expect(rosterProblem([antonV1, antonV2, antonV3])).toContain("версий");
  });

  it("не даёт добавить одну карту дважды", () => {
    expect(addToRosterProblem([antonV1], antonV1)).toContain("уже");
    expect(rosterProblem([antonV1, antonV1, boris])).toContain("повторяются");
  });

  it("переключает карту и уважает лимиты", () => {
    const cards = toggleRosterCard([antonV1], antonV1);
    expect(cards).toEqual([]);
    expect(toggleRosterCard([antonV1, antonV2], antonV3)).toHaveLength(2);
    expect(toggleRosterCard([antonV1, antonV2], boris)).toHaveLength(3);
  });
});

it("не берёт отдыхающую карту даже в сохранённой тройке, но разрешает вторую версию", () => {
  const tired = { ...antonV1, restRemaining: 2 };
  expect(addToRosterProblem([], tired)).toBe("Отдых: 2 боя");
  expect(addToRosterProblem([], { ...antonV1, restRemaining: 1 })).toBe("Отдых: 1 бой");
  expect(toggleRosterCard([], tired)).toEqual([]);
  expect(isRosterReady([tired, antonV2, boris])).toBe(false);
  expect(isRosterReady([{ ...tired, restRemaining: 0 }, antonV2, boris])).toBe(true);
});
