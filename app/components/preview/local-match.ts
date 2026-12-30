import { applyAction, createBattle, abilityState, abilityTargetKind, activeFighter, allFighters, canAttack, cardOf,
  effectiveAtk, effectiveSpd, legalTargets, summary } from "@/lib/battle/v11/engine";
import type { BattleState } from "@/lib/battle/v11/types";
import type { BattleView } from "@/lib/battle-client/types";

// Local hot-seat projection. No session, clock, reward or network transport.
export function localView(state: BattleState): BattleView {
  const actor = activeFighter(state);
  const fighters = allFighters(state).map(f => {
    const card = cardOf(f.cardId);
    const info = abilityState(state, f);
    return {
      ...f, characterId: card.characterId, rarity: card.rarity,
      atk: effectiveAtk(f), spd: effectiveSpd(f),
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
    id: "local", mode: "pvp", status: state.status, catalogVersion: "v1.1",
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
