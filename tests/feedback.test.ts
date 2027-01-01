import { expect, test } from "vitest";
import { feedback, statusLabel } from "@/app/components/battle/feedback";
import { localView } from "@/app/components/preview/local-match";
import { applyAction, createBattle } from "@/lib/battle/v11/engine";

const fight = () => createBattle({rules:2,
  seed:"practice", teamA:["C005","C010","C026"], teamB:["C011","C006","C036"],
});

test("opening, repeated polls, reconnect, rollback and unrelated histories are quiet",()=>{
  const state = fight();
  const before = structuredClone(localView(state));
  applyAction(state,state.activeUid!,{kind:"ability"});
  const after = localView(state);
  expect(feedback(null,after)).toEqual([]);
  expect(feedback(after,structuredClone(after))).toEqual([]);
  expect(feedback(after,before)).toEqual([]);
  expect(feedback({...before,id:"other"},after)).toEqual([]);
  expect(feedback(before,{...after,log:after.log.slice(-2)})).toEqual([]);
  expect(feedback(before,{...after,log:after.log.slice(1)})).toHaveLength(6);
});

test("mass buffs and fire reach both teams once and periodic damage marks only its target",()=>{
  const state = fight();
  const before = structuredClone(localView(state));
  applyAction(state,state.activeUid!,{kind:"ability"});
  const hits = feedback(before,localView(state));
  expect(hits).toHaveLength(6);
  for (const hit of hits) expect(hit.tones).toContain(hit.target.startsWith("0-")?"spdup":"burn");
  for (let i=0;i<6;i++) {
    const prev = structuredClone(localView(state));
    applyAction(state,state.activeUid!,{kind:"pass"});
    const tick = feedback(prev,localView(state)).find(c=>c.label);
    if (tick) {
      expect(tick).toMatchObject({label:"−2",tones:["burn"],target:state.activeUid});
      return;
    }
  }
  throw Error("missing burn tick");
});

test("loss excludes absorbed damage and overkill, even on KO",()=>{
  const state = fight();
  const f = state.fighters["1-0"];
  f.hp=2;
  f.shield=3;
  const before = structuredClone(localView(state));
  applyAction(state,state.activeUid!,{kind:"attack",target:f.uid});
  expect(f.alive).toBe(false);
  expect(feedback(before,localView(state))).toEqual([{target:f.uid,tones:["hit"],label:"−2"}]);
});

test("healing displays actual capped gain alongside the shield",()=>{
  const state = createBattle({rules:2,seed:"practice",teamA:["C074","C002","C026"],teamB:["C065","C006","C036"]});
  applyAction(state,"1-0",{kind:"attack",target:"0-1"});
  if (state.activeUid==="1-0") applyAction(state,"1-0",{kind:"pass"});
  const before = structuredClone(localView(state));
  applyAction(state,"0-0",{kind:"ability",target:"0-1"});
  const gain = state.fighters["0-1"].hp-before.teams.a[1].hp;
  expect(gain).toBeGreaterThan(0);
  expect(feedback(before,localView(state))[0]).toMatchObject({target:"0-1",label:"+"+gain,tones:["heal","shield"]});
});

test("stack count and remaining turns come directly from the active status",()=>{
  expect(statusLabel({id:"poison",value:3,turns:1})).toBe("Яд ×3 · 1 х.");
});

test("one poll spanning two attacks aggregates only the actual HP loss for each target",()=>{
  const state = fight();
  state.fighters["1-1"].shield=20;
  const prev=structuredClone(localView(state));
  applyAction(state,"0-0",{kind:"attack",target:"1-0"});
  applyAction(state,"0-0",{kind:"attack",target:"1-1"});
  const cues=feedback(prev,localView(state));
  expect(cues.find(c=>c.target==="1-1")?.label).toBe("");
  expect(cues.find(c=>c.target==="1-0")?.label).toBe("−"+(prev.teams.b[0].hp-state.fighters["1-0"].hp));
});

test("no old cues on a clock jump after a missed PvP poll",()=>{
  const state=fight();
  const before=structuredClone(localView(state));
  before.clock={deadline:60000,serverNow:1000,streak:[0,0]};
  applyAction(state,"0-0",{kind:"attack",target:"1-0"});
  const after=localView(state);
  after.clock={...before.clock,serverNow:19000};
  expect(feedback(before,after)).toEqual([]);
});
