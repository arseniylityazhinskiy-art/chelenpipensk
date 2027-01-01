"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { cards, rarities } from "@/lib/characters";
import { AbilityCard } from "@/app/components/ability-card";
import s from "./pack-stage.module.css";

export function useSectionMotion(screen:string) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const el = ref.current;
    if (!el?.animate || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const entrance = el.animate([{opacity:.45,transform:"translateY(7px)"},{opacity:1,transform:"none"}],
      {duration:210,easing:"ease-out"});
    return ()=>entrance.cancel();
  },[screen]);
  return ref;
}

export function SealedPack() {
  return <div className={s.pack} aria-hidden="true">
    <span/><span/>
  </div>;
}

export function Reveal({id,onClose,demo=false,craft=false}:{id:string; craft?:boolean; onClose:()=>void; demo?:boolean}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const [done,setDone] = useState(false);
  const card = cards.find(c=>c.id===id);
  useEffect(()=>{
    const el = dialog.current;
    if (!el) return;
    el.showModal();
    return ()=>el.close();
  },[]);
  if (!card) return null;
  const color = rarities.find(r=>r.id===card.rarity)?.color;
  return <dialog className={s.dialog} ref={dialog} aria-label={craft?"Итог крафта":demo?"Демо набора":"Набор открыт"}
    onCancel={onClose} data-rarity={card.rarity} data-done={done} style={{"--aura":color} as CSSProperties}>
    <strong>{demo?"Демо · без награды":craft?"Крафт завершён":"Набор открыт"}</strong>
    <div className={s.stage}>
      {!craft && <SealedPack/>}
      <div className={s.rays} aria-hidden="true"/>
      <div className={`reveal-card ${s.face}`} onAnimationEnd={e=>{
        if (e.target===e.currentTarget) {
          if (document.activeElement===dialog.current?.querySelector("[data-skip]")) close.current?.focus();
          setDone(true);
        }
      }}>
        <AbilityCard key={id} id={id}/>
      </div>
    </div>
    <div className={s.caption}>{card.rarityName} · {card.name}</div>
    <button type="button" ref={close} onClick={onClose}>{craft?"К коллекции":demo?"К наборам":"Забрать карточку"}</button>
    {!done && <button type="button" data-skip="" className={s.skip} onClick={()=>{
      setDone(true);
      close.current?.focus();
    }}>Пропустить</button>}
  </dialog>;
}

export function DemoPacks({onReveal}:{onReveal?:()=>void} = {}) {
  const [choice,setChoice] = useState(rarities[0].id);
  const [opened,setOpened] = useState(false);
  const sample = cards.find(c=>c.rarity===choice);
  return <section className={s.stock}>
    <h2>Наборы · демо</h2>
    <p>Выбери эффект раскрытия. Тестовая карта не добавляется в коллекцию.</p>
    <SealedPack/>
    <select aria-label="Редкость" value={choice} onChange={e=>setChoice(e.target.value)}>
      {rarities.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}
    </select>
    <button onClick={()=>{setOpened(true);onReveal?.();}}>Открыть набор</button>
    {opened && sample && <Reveal demo id={sample.id} onClose={()=>setOpened(false)}/>}
  </section>;
}
