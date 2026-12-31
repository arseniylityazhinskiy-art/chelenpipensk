import { expect, it } from "vitest";
import { frame, sequence } from "@/app/components/battle/computer-playback";
import { feedback } from "@/app/components/battle/feedback";
import { makeView, finishedView } from "./fixtures";
import type { ComputerStep } from "@/lib/battle-client/types";

const before = makeView({turnNo:0,actions:0});
const step: ComputerStep = {
  ...before, turn:{...before.turn!,actorUid:"1-0",side:1}, kind:"attack", targets:["0-2"],
};
const battle = finishedView({turnNo:1,actions:1});
const payload = {battle,computerSteps:[step]};

it("rejects old, incomplete, replayed and PvP responses",()=>{
  expect(sequence({battle},0)).toBeNull();
  expect(sequence(payload,1)).toBeNull();
  expect(sequence({...payload,replayed:true},0)).toBeNull();
  expect(sequence({...payload,battle:{...battle,mode:"pvp"}},0)).toBeNull();
  expect(sequence({...payload,computerSteps:[step,step]},0)).toBeNull();
});

it("shows server positions and keeps rewards off the field until the result",()=>{
  const queue = sequence(payload,0)!;
  expect(frame(queue).view.teams).toBe(step.teams);
  const hit = frame({...queue,phase:1});
  expect(hit.view.teams).toBe(battle.teams);
  expect(hit.view.reward).toBeNull();
  expect(battle.reward?.amount).toBe(30);
});

it("keeps shield absorption separate from HP loss",()=>{
  const old = makeView({turnNo:0,actions:0,log:[{round:1,turn:1,type:"turn-start"}]});
  old.teams.a[0].shield = 5;
  const next = makeView({turnNo:1,actions:1,log:[...old.log,{round:1,turn:1,type:"action"},
    {round:1,turn:1,type:"damage",target:"0-0",amount:9}]});
  next.teams.a[0].hp -= 4;
  expect(feedback(old,next,true)[0].label).toBe("−4\nЩит -5");
});
