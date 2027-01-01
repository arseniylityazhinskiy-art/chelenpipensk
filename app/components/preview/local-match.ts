import { basicDamage } from "@/lib/battle/v11/cards";
import { chooseAiAction } from "@/lib/battle/v11/ai";
import type { ComputerStep } from "@/lib/battle-client/types";
import { applyAction, createBattle, abilityState, abilityTargetKind, activeFighter, allFighters, canAttack, cardOf,
  effectiveAtk, effectiveSpd, legalTargets, summary } from "@/lib/battle/v11/engine";
import type { BattleState } from "@/lib/battle/v11/types";
import type { BattleView } from "@/lib/battle-client/types";

// Local hot-seat projection. No session, clock, reward or network transport.
export function localView(state: BattleState): BattleView {
  const actor = activeFighter(state);
  const fighters = allFighters(state).map(f => {
    const card = cardOf(f.cardId,state.rules);
    const info = abilityState(state, f);
    return {
      ...f, characterId: card.characterId, rarity: card.rarity,
      atk: basicDamage(effectiveAtk(f),state.rules), spd: effectiveSpd(f),
      ability: {
        ...info, name: card.name, cooldown: card.ability.cooldown,
        remaining: Math.max(0, f.cooldownReadyTurn - f.turnsTaken - 1),
        requiresTarget: abilityTargetKind(card.ability) !== null,
      },
    };
  });
  const a = { id: "a", displayName: "Состав А" };
  const b = { id: "b", displayName: "Состав Б" };
  const side = actor?.side ?? 0;
  const actions = state.log.filter(entry => entry.type === "action").length;
  const outcome = state.winner === 0 ? "win_a" : state.winner === 1 ? "win_b" : state.winner;
  return {
    rules:state.rules, id: "local", mode: "pvp", status: state.status, catalogVersion: "v1.1",
    turnNo: actions, actions, round: state.round, log: state.log,
    you: { playerId: side ? b.id : a.id, side }, players: {a, b},
    teams: { a: fighters.filter(f => !f.side), b: fighters.filter(f => f.side) },
    turn: actor ? {
      actorUid: actor.uid, side, round: state.round, od: state.od,
      canAttack: canAttack(state, actor),
      ability: fighters.find(f => f.uid === actor.uid)!.ability,
      targets: {
        enemy: legalTargets(state, actor, "enemy").map(f => f.uid),
        ally: legalTargets(state, actor, "ally").map(f => f.uid),
      },
    } : null,
    outcome, reward: null,
    summary: state.status === "finished" ? { ...summary(state), actions, winner: outcome } : null,
    createdAt: "", expiresAt: "", finishedAt: null,
  };
}

// Rehearse the report using ordinary legal actions. Mirrored teams keep
// their HP equal when both pass until the engine's round limit.
export function resultExample(outcome: "win" | "loss" | "draw") {
  const teamA = ["C005","C008","C011"];
  const state = createBattle({ seed:"report", teamA,
    teamB: outcome === "draw" ? teamA : ["C041","C054","C075"] });
  while (state.status === "active") {
    const actor = activeFighter(state)!;
    const attack = outcome !== "draw" && actor.side === (outcome === "win" ? 0 : 1);
    applyAction(state,actor.uid,attack
      ? { kind:"attack", target:legalTargets(state,actor,"enemy")[0].uid }
      : { kind:"pass" });
  }
  return state;
}

// Reach the final AI sequence through real engine decisions and four human passes.
export function computerExample() {
  const state = createBattle({
    seed: "208".padStart(64, "0"),
    teamA: ["C065", "C006", "C021"], teamB: ["C005", "C070", "C075"],
  });
  let passes = 0;
  while (state.activeUid && passes < 4) {
    const uid = state.activeUid;
    if (state.fighters[uid].side === 1) applyAction(state, uid, chooseAiAction(state, uid));
    else {
      applyAction(state, uid, { kind: "pass" });
      passes++;
    }
  }
  const computerSteps: ComputerStep[] = [];
  while (state.status === "active" && state.activeUid && activeFighter(state)?.side === 1) {
    const uid = state.activeUid;
    const { turn, teams, log, round, actions, turnNo } = structuredClone(localView(state));
    const action = chooseAiAction(state, uid);
    applyAction(state, uid, action);
    const targets = new Set<string>();
    if (action.kind === "defend") targets.add(uid);
    if ("target" in action && action.target) targets.add(action.target);
    if (action.kind === "ability" && action.allyTarget) targets.add(action.allyTarget);
    for (const event of state.log.slice(log.length)) {
      if (event.type === "turn-end" || event.type === "turn-start") break;
      if (event.target) targets.add(event.target);
    }
    computerSteps.push({ turn: turn!, teams, log, round, actions, turnNo,
      kind: action.kind, targets: [...targets] });
  }
  const battle = localView(state);
  battle.mode = "pve";
  battle.you = { playerId: battle.players.a.id, side: 0 };
  return { battle, computerSteps };
}
