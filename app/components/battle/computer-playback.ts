import { useCallback, useEffect, useState } from "react";
import type { BattlePayload, BattleView } from "@/lib/battle-client/types";

export function sequence(payload: BattlePayload, firstTurn: number) {
  const { battle, computerSteps: steps } = payload;
  if (payload.replayed || battle.mode !== "pve" || !steps?.length ||
      firstTurn + steps.length !== battle.turnNo ||
      !steps.every((s, i) => s.turnNo === firstTurn + i && s.turn?.side === 1 &&
        s.teams.b.some(f => f.uid === s.turn.actorUid && f.alive))) return null;
  return { battle, steps, phase: 0 };
}

type Queue = NonNullable<ReturnType<typeof sequence>>;

export function frame(queue: Queue) {
  const { battle, steps, phase } = queue;
  const index = Math.floor(phase / 2);
  const step = steps[index];
  const impact = phase % 2 === 1;
  const state = impact ? steps[index + 1] ?? battle : step;
  // The final snapshot stays in the controller. Staged frames never carry a reward.
  const view: BattleView = {
    ...battle, teams: state.teams, round: state.round, turn: state.turn,
    actions: state.actions, turnNo: state.turnNo, log: state.log,
    status: "active", summary: null, outcome: null, reward: null, packReward: undefined, finishedAt: null,
  };
  const periodic = [];
  if (impact) {
    // Events after the action boundary belong to automatic turn starts.
    for (let i = view.log.length - 1; i >= 0; i--) {
      const e = view.log[i];
      if (e.type === "action") break;
      if (e.type === "damage" && e.effect === "burn") periodic.push("Горение");
      if (e.type === "damage" && e.effect === "poison") periodic.push("Яд");
      if (e.type === "heal" && e.note === "regen") periodic.push("Регенерация");
    }
  }
  return { view, step, impact, index, count: steps.length, periodic: [...new Set(periodic.reverse())] };
}

export type ComputerFrame = ReturnType<typeof frame>;

export function useComputerPlayback(battle: BattleView | null) {
  const [queue, setQueue] = useState<Queue | null>(null);
  const current = queue && queue.battle === battle ? queue : null;
  const skip = useCallback(() => setQueue(null), []);
  const play = useCallback((payload: BattlePayload, firstTurn: number) => {
    setQueue(document.hidden || matchMedia("(prefers-reduced-motion: reduce)").matches
      ? null : sequence(payload, firstTurn));
  }, []);

  useEffect(() => {
    if (!current) return;
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    const delay = Math.min(current.phase % 2 ? 500 : 360, 3000 / current.steps.length);
    const timer = window.setTimeout(() => {
      setQueue(q => q !== current ? q : q.phase + 1 >= 2 * q.steps.length
        ? null : { ...q, phase: q.phase + 1 });
    }, delay);
    document.addEventListener("visibilitychange", skip);
    window.addEventListener("offline", skip);
    window.addEventListener("pagehide", skip);
    media.addEventListener?.("change", skip);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", skip);
      window.removeEventListener("offline", skip);
      window.removeEventListener("pagehide", skip);
      media.removeEventListener?.("change", skip);
    };
  }, [current, skip]);
  return { playback: current ? frame(current) : null, play, skip };
}
