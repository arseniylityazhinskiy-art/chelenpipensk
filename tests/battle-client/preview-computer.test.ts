import { expect, it } from "vitest";
import { computerExample } from "@/app/components/preview/local-match";
import { sequence } from "@/app/components/battle/computer-playback";

it("restarts the local AI demonstration from intact engine snapshots", () => {
  const demo = computerExample();
  expect(sequence(demo, demo.computerSteps[0].turnNo)?.steps).toHaveLength(8);
  expect(demo.battle).toMatchObject({ status: "finished", outcome: "win_b", reward: null });
  const steps = demo.computerSteps;
  expect(steps[0].teams.a.every(f=>f.alive)).toBe(true);
  expect(steps[0].turn.actorUid).toBe(steps[1].turn.actorUid);
  expect(steps[0].targets).not.toEqual(steps[1].targets);
  expect(steps[0].turn.actorUid).not.toBe(steps[2].turn.actorUid);
  expect(steps[4].kind).toBe("ability");
  expect(steps[4].targets).toHaveLength(4);
  expect(computerExample()).toEqual(demo);
});
