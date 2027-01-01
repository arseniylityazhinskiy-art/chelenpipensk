"use client";

import type { RulesVersion } from "@/lib/battle/v11/cards";
import { useRef, useState } from "react";
import { cards, displayCard } from "@/lib/characters";
import { formatAbility } from "@/lib/ability-copy";
import { CardFace } from "./card-face";
import css from "./ability-card.module.css";

export function AbilityCard({id, rules, reverse = false}: {rules?: RulesVersion; id:string; reverse?:boolean}) {
  const [back, setBack] = useState(reverse);
  const card = displayCard(id, rules);
  if (!card) return null;
  const copy = formatAbility(card.ability);
  return <div className={css.reader} data-side={back ? "back" : "front"}>
    <button type="button" className={css.flip} aria-label={back ? "Лицевая сторона" : `Способность ↻ · ${card.name}, ${card.characterName}, ${card.rarityName}. Здоровье ${card.stats.hp}, атака ${card.stats.attack}, скорость ${card.stats.speed}`}
      onClick={() => setBack(!back)}>
      <span className={css.label}>{back ? "Лицевая сторона" : `Способность ↻ · ${card.name}, ${card.characterName}, ${card.rarityName}. Здоровье ${card.stats.hp}, атака ${card.stats.attack}, скорость ${card.stats.speed}`}</span>
      {!back && <CardFace rules={rules} id={id} mode="detail"/>}
    </button>
    {back && <section className={css.sheet} aria-live="polite" onClick={() => setBack(false)}>
      <small>{card.characterName} · {id}</small>
      <h3>{card.name}</h3>
      <b>{card.ability.category} · {copy.price}</b>
      <div>{copy.delay}</div>
      <ol>{copy.lines.map((line,i) => <li key={i}>{line}</li>)}</ol>
      {rules!==1 && <p>Меч показывает урон обычного удара до защиты и щита. Сначала меняется атака бойца, затем берётся 80% с округлением до целого.</p>}
      {copy.notes.map(note => <p key={note}>{note}</p>)}
    </section>}
  </div>;
}

export function AbilityInfo({ids, label, rules}: {rules?: RulesVersion; ids:string[]; label:string}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [selected,setSelected] = useState<string>();
  return <>
    <button type="button" className={css.info} aria-label={"Способность · " + label}
      aria-haspopup="dialog" onClick={() => {setSelected(ids[0]); dialog.current?.showModal();}}>ⓘ Способность</button>
    <dialog className={css.modal} ref={dialog} aria-label={"Способность · " + label} onClose={()=>setSelected(undefined)}>
      <button className={css.info} type="button" onClick={()=>dialog.current?.close()}>Закрыть</button>
      {selected && <>
        {ids.length > 1 && <select aria-label="Боец" value={selected} onChange={e=>setSelected(e.target.value)}>
          {ids.map(id=><option key={id} value={id}>{id} · {cards.find(c=>c.id===id)?.name}</option>)}
        </select>}
        <AbilityCard rules={rules} key={selected} id={selected} reverse/>
      </>}
    </dialog>
  </>;
}
