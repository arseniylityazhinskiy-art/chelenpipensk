import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import { CARDS_V11, CURRENT_RULES, ORIGINAL_CARDS, V2_CARDS } from "@/lib/battle/v11/cards";
import { applyAction, createBattle, cardOf, abilityTargetKind, replayBattle, type BattleAction } from "@/lib/battle/v11";

it("matches the approved E simulation including all 80 ordered abilities", () => {
  expect(CURRENT_RULES).toBe(3);
  expect(CARDS_V11[46]).toMatchObject({ id: "C047", name: "40 лет, а я ничего не успел" });
  expect(V2_CARDS[46].name).toBe("Глоток свежести");
  // Restore only the cosmetic rename for the original E simulation digest.
  const approved = CARDS_V11.map(c => c.id === "C047" ? { ...c, name: "Глоток свежести" } : c);
  expect(createHash("sha256").update(JSON.stringify(approved)).digest("hex"))
    .toBe("d90d722107663a98afc5c725d9d48eddc16700b808183de9c438c57ee137f6cc");
  for (const [i,card] of CARDS_V11.entries()) {
    expect(cardOf(card.id,1)).toEqual(ORIGINAL_CARDS[i]);
    expect(cardOf(card.id,2)).toEqual(V2_CARDS[i]);
    expect(cardOf(card.id,3)).toEqual(card);
  }
});

it.each(CARDS_V11.map(c=>c.id))("%s spends exactly the E cost and replays both targets and effects", id=>{
  const n=Number(id.slice(1))-1;
  const partner=(k:number)=>"C"+String((n+k)%80+1).padStart(3,"0");
  const input={seed:"E-"+id,teamA:[id,partner(5),partner(10)],teamB:["C011","C016","C031"]};
  const state=createBattle(input);
  const actor=state.fighters["0-0"];
  const journal:{uid:string; action:BattleAction}[]=[];
  const act=(action:BattleAction)=>{
    const uid=state.activeUid!;
    journal.push({uid,action});
    applyAction(state,uid,action);
  };
  while(state.activeUid!==actor.uid && journal.length<6) act({kind:"pass"});
  expect(state.activeUid).toBe(actor.uid);
  const ability=cardOf(id).ability;
  const target=abilityTargetKind(ability);
  const turn=actor.turnsTaken;
  act({kind:"ability",...(target && {target:target==="ally"?"0-1":"1-0"}),
    ...(target==="pair" && {allyTarget:"0-1"})});
  expect(actor.cooldownReadyTurn).toBe(turn+ability.cooldown+1);
  // A fighter can close one round and immediately open the next one.
  const sameTurn = state.activeUid === actor.uid && actor.turnsTaken === turn;
  expect(sameTurn).toBe(ability.cost === 1);
  expect(state.od).toBe(sameTurn ? 1 : 2);
  if(id==="C006") expect(state.fighters["1-0"].effects).toContainEqual(expect.objectContaining({id:"poison",value:2}));
  if(id==="C007") expect(state.fighters["1-0"].effects).toContainEqual(expect.objectContaining({id:"burn",value:3}));
  expect(replayBattle({...input,rules:3,actions:journal}).state).toEqual(state);
});
