import { abilityState, abilityTargetKind, activeFighter, allFighters, canAttack, cardOf,
  effectiveAtk, effectiveSpd, legalTargets } from "@/lib/battle/v11/engine";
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
    outcome: null, summary: null, reward: null,
    createdAt: "", expiresAt: "", finishedAt: null,
  };
}
