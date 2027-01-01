import { expect, it } from "vitest";
import { applyAction, createBattle, replayBattle, abilityState, effectiveAtk } from "@/lib/battle/v11";
import { ORIGINAL_CARDS, V2_CARDS as CARDS_V11 } from "@/lib/battle/v11/cards";

const input = { seed:"pace", teamA:["C005","C016","C021"], teamB:["C012","C031","C011"] };
it("changes only health and cooldown in the 80 combat records",()=>{
  expect(CARDS_V11).toEqual(ORIGINAL_CARDS.map(c=>({
    ...c, hp:Math.round(c.hp*1.2),
    ability:{...c.ability,cooldown:c.ability.cooldown===4?3:2},
  })));
});

it.each([1,2] as const)("rules %i apply modifiers before rounding and defense, replay exactly",rules=>{
  const state=createBattle({...input,rules});
  const actor=state.fighters["0-0"], target=state.fighters["1-0"];
  expect(actor.maxHp).toBe(rules===1?35:42);
  expect(abilityState(state,actor).cooldown).toBe(rules===1?4:3);
  actor.effects.push({id:"weaken",value:2,turns:2,appliedOnOwnTurn:false});
  expect(effectiveAtk(actor)).toBe(7);
  target.shield=2;
  target.defending=true;
  const action={kind:"attack",target:target.uid} as const;
  applyAction(state,actor.uid,action);
  expect(target.hp).toBe(target.maxHp-3);
  expect(target.shield).toBe(0);
  applyAction(state,actor.uid,action);
  expect(target.hp).toBe(target.maxHp-3-(rules===1?7:6));
  const actions=[action,action].map(a=>({uid:actor.uid,action:a}));
  const replay=replayBattle({...input,rules,actions});
  expect(replay.problem).toBeNull();
  expect(replay.state.fighters[target.uid].hp).toBe(rules===1?7:16);
});
