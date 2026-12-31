import { POLL_INTERVALS_MS } from "@/lib/battle-client/poll";
import type { BattleView, EffectId, FighterEffect } from "@/lib/battle-client/types";

export type Tone = EffectId | "hit" | "heal" | "shield" | "guard";
export type Cue = { target:string; tones:Tone[]; label:string };

export function statusLabel(effect:FighterEffect) {
  const labels = {
    burn:"Горение", poison:"Яд", regen:"Регенерация", atkup:"ATK ↑",
    spdup:"SPD ↑", weaken:"ATK ↓", slow:"SPD ↓",
  };
  const value = effect.id === "poison" ? "×" : "";
  return labels[effect.id] + " " + value + effect.value + " · " + effect.turns + " х.";
}

// One response may also contain AI moves. Count back by action markers,
// then verify the seam in the rolling log. Never infer targets from notes.
export function feedback(before:BattleView | null, now:BattleView, playing = false):Cue[] {
  if (!before || before.id !== now.id || before.status !== "active" ||
      now.actions <= before.actions || now.turnNo < before.turnNo) return [];
  // A stale PvP clock indicates a catch-up snapshot, not a live hit.
  if (before.clock && now.clock && now.clock.serverNow - before.clock.serverNow > 2 * POLL_INTERVALS_MS.active) return [];
  let remaining = now.actions - before.actions;
  let start = now.log.length;
  while (start && remaining) {
    if (now.log[--start].type === "action") remaining--;
  }
  if (remaining || !start || !before.log.length ||
      JSON.stringify(now.log.slice(0,start)) !== JSON.stringify(before.log.slice(-start))) return [];

  const events = now.log.slice(start);
  const old = [...before.teams.a,...before.teams.b];
  const result:Cue[] = [];
  for (const f of [...now.teams.a,...now.teams.b]) {
    const prev = old.find(p=>p.uid===f.uid && p.cardId===f.cardId);
    if (!prev?.alive) continue;
    const tones = new Set<Tone>();
    let healed = 0;
    for (const e of events) {
      if (e.target !== f.uid) continue;
      if (e.type === "effect" && e.effect) tones.add(e.effect);
      if (!e.amount || e.amount < 0) continue;
      if (e.type === "damage") tones.add(e.effect ?? "hit");
      if (e.type === "heal") {
        healed += e.amount;
        tones.add("heal");
      }
      if (e.type === "shield") tones.add("shield");
    }
    if (f.defending && !prev.defending) tones.add("guard");
    // Logged damage can include shield absorption and overkill. Healing
    // entries already contain the amount restored after the max HP cap.
    const lost = prev.hp + healed - f.hp;
    let label = [lost>0 && "−"+lost, healed>0 && "+"+healed].filter(Boolean).join(" ");
    const shield = f.shield - prev.shield;
    if (playing && shield) {
      tones.add("shield");
      label = [label, "Щит " + (shield > 0 ? "+" : "") + shield].filter(Boolean).join("\n");
    }
    if (tones.size || label) result.push({target:f.uid, tones:[...tones], label});
  }
  return result;
}
