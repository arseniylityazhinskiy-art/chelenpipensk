import { expect, it } from "vitest";
import { levelInfo, levelOf, levelPacks, threshold } from "@/lib/game/levels";

it.each([[0,1],[99,1],[100,2],[249,2],[250,3],[449,3],[450,4],[699,4],[700,5],[1000,6],[2700,10]])(
  "%i XP → level %i", (xp,level) => expect(levelOf(xp)).toBe(level),
);

it("every reachable integer boundary including int4 max", () => {
  const end = levelOf(2147483647);
  expect(threshold(end+1)).toBeGreaterThan(2147483647);
  for (let i=2;i<=end;i++) {
    expect(levelOf(threshold(i)-1)).toBe(i-1);
    expect(levelOf(threshold(i))).toBe(i);
  }
  for (const xp of [NaN, Infinity, -1, 0.1, 2147483648]) expect(()=>levelOf(xp)).toThrow();
});

it("milestone rewards replace the normal grant and badges continue", () => {
  expect([1,2,4,5,6,10,15,20,25].map(levelPacks)).toEqual([0,1,1,3,1,3,3,3,3]);
  expect([1,5,10,15,20,25].map(n=>levelInfo(threshold(n)).title)).toEqual([
    "Новобранец","Боец арены","Ветеран арены","Мастер арены","Легенда арены","Легенда арены",
  ]);
  expect(levelInfo(threshold(26))).toMatchObject({level:26,milestone:25,next:threshold(27)});
});
