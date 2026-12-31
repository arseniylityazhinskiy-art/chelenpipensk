import { useEffect, useRef } from "react";
import type { BattleView } from "@/lib/battle-client/types";
import {feedback, type Tone} from "./feedback";
import css from "./feedback.module.css";

const paths = {
  burn:"M12 2C14 10 21 10 20 16a8 8 0 1 1-16-2l4-6 1 4Z M12 14q-6 7 0 8 6-1 0-8Z",
  poison:"M5 14a9 9 0 1 1 14 0v3h-3v4H8v-4H5Z M8 10h1v1H8Z M15 10h1v1h-1Z M12 18v3",
  regen:"M12 6v12M6 12h12M4 6a10 10 0 1 0 5-3L5 3l2-2",
  atkup:"M4 20 18 6M12 6h6v6M4 12l8 8",
  weaken:"M4 4l14 14m-6 0h6v-6M4 12l8-8",
  spdup:"m4 18 8-7 8 7M4 11l8-7 8 7",
  slow:"m4 6 8 7 8-7M4 13l8 7 8-7",
  shield:"M12 2 3 5v7q1 6 9 10 8-4 9-10V5Z",
  guard:"M12 2 3 5v7q1 6 9 10 8-4 9-10V5ZM8 12l3 3 5-6",
  heal:"M12 4v16M4 12h16",
  hit:"M12 2l2 7 8 3-8 3-2 7-2-7-8-3 8-3Z",
};

export function Mark({tone}:{tone:Tone}) {
  return <svg aria-hidden="true" className={css.mark} data-tone={tone} viewBox="0 0 24 24">
    <path d={paths[tone]} />
  </svg>;
}

export function useFeedback(view:BattleView, stale:boolean, playing = false) {
  const running = useRef<Animation[]>([]);
  const previous = useRef<BattleView | null>(null);
  const root = useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const reset = () => { previous.current = null; running.current.splice(0).forEach(a=>a.cancel()); };
    document.addEventListener("visibilitychange",reset);
    window.addEventListener("offline",reset);
    window.addEventListener("online",reset);
    return ()=>{
      reset();
      document.removeEventListener("visibilitychange",reset);
      window.removeEventListener("offline",reset);
      window.removeEventListener("online",reset);
    };
  },[]);
  useEffect(()=>{
    const from = previous.current;
    if (!stale && from?.id===view.id && from.actions>view.actions) return;
    previous.current = stale || document.hidden ? null : view;
    if (!previous.current || !root.current || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (!playing && view.mode === "pve" && from && view.actions > from.actions + 1) return;
    const effects:Animation[] = [];
    for (const cue of feedback(from,view,playing)) {
      const fighter = Array.from(root.current.querySelectorAll<HTMLElement>("[data-fighter]"))
        .find(el=>el.dataset.fighter===cue.target);
      const flash = fighter?.querySelector<HTMLElement>("[data-flash]");
      if (!fighter || !flash || !flash.animate) continue;
      const hurt = cue.label.startsWith("−");
      flash.textContent = cue.label;
      flash.dataset.flash = hurt ? "hit" : cue.label ? "heal" : "";
      if (flash.textContent) effects.push(flash.animate([
        {opacity:0,transform:"translateY(7px)"},{opacity:1,offset:.14},
        {opacity:1,offset:.68},{opacity:0,transform:"translateY(-14px)"}
      ],{duration:playing ? 710 : 950,easing:"ease-out"}));
      if (hurt) effects.push(fighter.animate([{transform:"none"},{transform:"translateX(-3px)"},
        {transform:"translateX(2px)"},{transform:"none"}],190));
      const tones = cue.tones.filter(t=>t!=="hit");
      const tone = tones.find(t=>t==="burn" || t==="poison") ?? tones[0] ?? (hurt ? "hit" : "heal");
      fighter.dataset.pulse = tone;
      const sparks = fighter.querySelector<HTMLElement>("[data-sparks]");
      if (sparks && (tone==="burn" || tone==="poison")) {
        effects.push(sparks.animate([
          {opacity:0,transform:"translateY(10px) scale(.8)"},
          {opacity:1,offset:.28},
          {opacity:0,transform:"translateY(-15px) scale(1.08)"}
        ],{duration:830,easing:"ease-out"}));
      }
      const glow = getComputedStyle(fighter).getPropertyValue("--pulse");
      effects.push(fighter.animate([{boxShadow:"inset 0 0 24px "+glow},{boxShadow:"inset 0 0 0 transparent"}],550));
      for (const icon of fighter.querySelectorAll<SVGElement>("[data-tone]")) {
        if (tones.some(t=>t===icon.dataset.tone)) effects.push(icon.animate([
          {transform:"scale(.7)"},{transform:"scale(1.35)"},{transform:"scale(1)"}
        ],480));
      }
    }
    if (effects.length) {
      running.current.forEach(a=>a.cancel());
      running.current = effects;
    }
  },[view,stale,playing]);
  return root;
}
