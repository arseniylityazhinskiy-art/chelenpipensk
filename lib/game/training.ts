import { activeFighter, applyAction, createBattle, legalTargets } from "@/lib/battle/v11/engine";
import type { BattleState } from "@/lib/battle/v11/types";

export const lessonCards = ["C005","C009","C026"];
export const steps = ["pack","reveal","team","ability","attack","defend","finish","result"] as const;
export type Lesson = {step:typeof steps[number]; team:string[]; target?:string};
export const initialLesson:Lesson = {step:"pack",team:[]};

export function restoreLesson(raw:string|null):Lesson {
  if (!raw) return initialLesson;
  try {
    const {step,team,target} = JSON.parse(raw);
    if (!steps.includes(step) || !Array.isArray(team) || team.some(id=>!lessonCards.includes(id))
      || new Set(team).size!==team.length) return initialLesson;
    if (steps.indexOf(step)>=3 && team.length!==3) return initialLesson;
    if (steps.indexOf(step)>=5 && !["1-0","1-1","1-2"].includes(target)) return initialLesson;
    return {step,team,target};
  } catch {
    return initialLesson;
  }
}

function strike(state:BattleState) {
  const actor = activeFighter(state)!;
  const enemies = legalTargets(state,actor,"enemy");
  const target = enemies.find(f=>f.defending) ?? enemies[0];
  applyAction(state,actor.uid,{kind:"attack",target:target.uid});
}

// Replay a short deterministic lesson, never deserialize a live match.
export function trainingBattle({team,step,target}:Lesson) {
  const state = createBattle({seed:"lesson0",teamA:[...team].sort(),teamB:["C011","C016","C031"]});
  if (step==="ability") return state;
  applyAction(state,state.activeUid!,{kind:"ability"});
  while (activeFighter(state)?.side===1) strike(state);
  if (step==="attack") return state;
  applyAction(state,state.activeUid!,{kind:"attack",target:target!});
  if (step==="defend") return state;
  applyAction(state,state.activeUid!,{kind:"defend"});
  if (step==="result") {
    while (state.status==="active") strike(state);
  }
  return state;
}
