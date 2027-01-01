import { expect, it } from "vitest";
import { abilityState, abilityTargetKind, applyAction, cardOf, chooseAiAction,
  createBattle, legalTargets, replayBattle, type StoredAction } from "@/lib/battle/v11";

it("makes repeatable choices without mutating battle or initiative RNG", () => {
  const state = createBattle({seed:"choice",teamA:["C065","C006","C021"],teamB:["C005","C070","C075"]});
  const before = structuredClone(state);
  const action = chooseAiAction(state,state.activeUid!);
  expect(state).toEqual(before);
  expect(chooseAiAction(before,before.activeUid!)).toEqual(action);
});

it("plays legal actions across the catalog without passing and replays the journal", () => {
  const skills = new Set<string>();
  const kinds = new Set<string>();
  for (let i=0; i<80; i++) {
    const id = (offset:number) => "C"+String(1+(i+offset)%80).padStart(3,"0");
    const input = {seed:"legal"+i,teamA:[id(0),id(11),id(22)],teamB:[id(33),id(44),id(55)]};
    const state = createBattle(input);
    const actions: StoredAction[] = [];
    while (state.status === "active") {
      const uid = state.activeUid!;
      const actor = state.fighters[uid];
      const action = chooseAiAction(state,uid);
      kinds.add(action.kind);
      if (action.kind === "ability") {
        expect(abilityState(state,actor).usable).toBe(true);
        const ability = cardOf(actor.cardId).ability;
        const kind = abilityTargetKind(ability);
        for (const step of ability.steps) skills.add(step.kind);
        if (!kind) expect(action.target).toBeUndefined();
        else expect(legalTargets(state,actor,kind==="ally"?"ally":"enemy").map(f=>f.uid)).toContain(action.target);
        if (kind==="pair") expect(legalTargets(state,actor,"ally").map(f=>f.uid)).toContain(action.allyTarget);
      }
      if (action.kind === "defend") {
        expect(state.od).toBe(1);
        expect(actor.hp).toBeLessThan(actor.maxHp);
      }
      actions.push({uid,action});
      applyAction(state,uid,action);
    }
    const replay = replayBattle({...input,actions});
    expect(replay.problem).toBeNull();
    expect(replay.state).toEqual(state);
  }
  expect(kinds).toEqual(new Set(["ability","attack","defend"]));
  expect([...skills]).toEqual(expect.arrayContaining(["heal","shield","damage","burn"]));
}, 30000);
