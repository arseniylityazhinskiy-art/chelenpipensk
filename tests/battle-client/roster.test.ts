import { describe, expect, it } from "vitest";
import {
  addToRosterProblem,
  emptySlots,
  isRosterReady,
  roleOf,
  rosterProblem,
  toggleRosterCard,
} from "@/lib/battle-client/roster";
import type { RosterCard } from "@/lib/battle-client/roster";

/**
 * Подсказки по составу: три карты, три разных персонажа, не больше двух карт
 * одной роли. Проверяем только композицию — боевые правила остаются на сервере.
 */
const striker = (id: string): RosterCard => ({ id, characterId: "anton_mosalev" });
const striker2 = (id: string): RosterCard => ({ id, characterId: "timur_golubenkov" });
const striker3 = (id: string): RosterCard => ({ id, characterId: "gleb_kozlenko" });
const guardian = (id: string): RosterCard => ({ id, characterId: "danila_polushin" });
const seer = (id: string): RosterCard => ({ id, characterId: "sergey_feoktistov" });

describe("состав на бой", () => {
  it("знает роли персонажей из утверждённого каталога", () => {
    expect(roleOf("danila_polushin")).toBe("guardian");
    expect(roleOf("sergey_feoktistov")).toBe("seer");
    expect(roleOf("нет такого")).toBeNull();
  });

  it("готов только полный корректный состав", () => {
    expect(rosterProblem([])).toContain("3");
    expect(rosterProblem([striker("C001"), guardian("C016")])).toContain("3");
    expect(isRosterReady([striker("C001"), guardian("C016"), seer("C021")])).toBe(true);
    expect(emptySlots([striker("C001")])).toBe(2);
    expect(emptySlots([striker("C001"), guardian("C016"), seer("C021")])).toBe(0);
  });

  it("запрещает повторы карт и персонажей", () => {
    expect(rosterProblem([striker("C001"), striker2("C001"), seer("C021")])).toContain("повторяются");
    expect(rosterProblem([striker("C001"), striker2("C006"), seer("C011")])).toBeNull();
    expect(rosterProblem([striker("C001"), striker2("C006"), seer("C011"), guardian("C016")])).toContain("3");
    expect(rosterProblem([{ id: "A", characterId: "anton_mosalev" }, { id: "B", characterId: "anton_mosalev" }, seer("C021")]))
      .toContain("персонажа");
  });

  it("не даёт собрать три карты одной роли", () => {
    const cards = [striker("C001"), striker2("C006")];
    expect(addToRosterProblem(cards, striker3("C011"))).toContain("одной роли");
    expect(addToRosterProblem(cards, guardian("C016"))).toBeNull();
    expect(rosterProblem([striker("C001"), striker2("C006"), striker3("C011")])).toContain("одной роли");
  });

  it("объясняет, почему карту нельзя добавить", () => {
    expect(addToRosterProblem([], striker("C001"))).toBeNull();
    expect(addToRosterProblem([striker("C001")], striker("C001"))).toContain("уже в составе");
    expect(addToRosterProblem([striker("C001")], { id: "C002", characterId: "anton_mosalev" })).toContain(
      "Персонаж уже",
    );
    expect(
      addToRosterProblem([striker("C001"), guardian("C016"), seer("C021")], guardian("C026")),
    ).toContain("уже 3");
  });

  it("переключает карту в составе", () => {
    const cards = [striker("C001")];
    expect(toggleRosterCard(cards, striker("C001"))).toEqual([]);
    expect(toggleRosterCard(cards, guardian("C016"))).toEqual([striker("C001"), guardian("C016")]);
    expect(toggleRosterCard(cards, striker2("C006"))).toEqual([striker("C001"), striker2("C006")]);
  });
});
