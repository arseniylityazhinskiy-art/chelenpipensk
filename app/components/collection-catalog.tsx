"use client";

import { useState, type CSSProperties, type ReactNode } from "react";
import { cards, rarities } from "@/lib/characters";
import { CardFace } from "./card-face";
import { getRarityColor } from "./card-rarity-label";
import s from "./game-sections.module.css";
import c from "./collection-catalog.module.css";

type Card = typeof cards[number];
type Stock = {id:string; quantity:number; discovered?:boolean};

function CardBack({rarity,label}:{rarity:string;label:string}) {
  return <div className={c.slot} role="img" aria-label={`Закрытая карта · ${label}`}
    style={{"--ink":getRarityColor(rarity)} as CSSProperties}>
    <div className={c.back} aria-hidden="true">
      <svg viewBox="0 0 120 180" fill="none" stroke="currentColor" focusable="false">
        <path d="M6 20 20 6H100L114 20V160L100 174H20L6 160Z"/>
        <path d="M6 37V6H37M83 6H114V37M114 143V174H83M37 174H6V143"/>
        <path d="M60 26 106 90 60 154 14 90Z" opacity=".45"/>
        <circle cx="60" cy="41" r="24" fill="#18191c"/>
        <path d="M46 31l8 5 6-10 6 10 8-5-4 13H50Z" fill="currentColor"/>
        <path d="M50 48H70M53 52H67" strokeWidth="2"/>
        <circle cx="60" cy="90" r="34"/><circle cx="60" cy="90" r="31" opacity=".45"/>
        <path fill="currentColor" d="m60 145 4 9-4 9-4-9zM8 90l4-6 4 6-4 6zm96 0 4-6 4 6-4 6z"/>
      </svg>
      <span>?</span>
    </div>
  </div>;
}

export function catalogSlots(stock:readonly Stock[], query:string, rarity:string, sort:string, availability="") {
  const counts = new Map(stock.map(item=>[item.id,item]));
  const text = query.trim().toLowerCase();
  const rank = (card:Card)=>rarities.findIndex(r=>r.id===card.rarity);
  return cards.map(card=>{
    const item=counts.get(card.id);
    const quantity=item?.quantity ?? 0;
    return {card,quantity,known:quantity>0 || item?.discovered===true};
  }).filter(({known,quantity})=>availability==="missing" ? known && !quantity :
    availability==="locked" ? !known : availability==="known" ? known : true)
    .filter(({card,known})=>(!rarity || card.rarity===rarity) && (!text ||
      (known && [card.name,card.characterName].some(name=>name.toLowerCase().includes(text)))))
    .sort((a,b)=>sort==="quantity" ? b.quantity-a.quantity :
      (rank(a.card)-rank(b.card))*(sort==="desc"?-1:1));
}

type Props = {
  stock:readonly Stock[];
  gridClass:string;
  renderCard:(card:Card,quantity:number)=>ReactNode;
  onFilter:()=>void;
  stale?:boolean;
};

export function CollectionCatalog({stock,gridClass,renderCard,onFilter,stale}:Props) {
  const [query,setQuery]=useState("");
  const [rarity,setRarity]=useState("");
  const [sort,setSort]=useState("asc");
  const [availability,setAvailability]=useState("");
  const slots=catalogSlots(stock,query,rarity,sort,availability).filter(item=>!stale || item.known);
  const people=new Map<string,Card[]>();
  for (const {card,known} of slots) {
    if (!known) continue;
    const group=people.get(card.characterName) ?? [];
    group.push(card);
    people.set(card.characterName,group);
  }
  function search(value:string) {
    onFilter();
    setQuery(value);
  }
  return <>
    <div className={s.controls}>
      <label className={s.search}>
        <svg aria-hidden viewBox="0 0 24 24"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>
        <input type="search" aria-label="Найти персонажа или карту среди полученных"
          placeholder="Поиск по полученным" value={query} onChange={e=>search(e.target.value)}/>
      </label>
      <div className={c.filters}>
        <select aria-label="Редкость" value={rarity} onChange={e=>{onFilter();setRarity(e.target.value);}}>
          <option value="">Все редкости</option>
          {rarities.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
        <select aria-label="Наличие" value={availability} onChange={e=>{onFilter();setAvailability(e.target.value);}}>
          <option value="">Все карты</option>
          <option value="known">Открытые</option>
          <option value="missing">Нет в наличии</option>
          <option value="locked">Закрытые</option>
        </select>
        <select aria-label="Сортировка" value={sort} onChange={e=>setSort(e.target.value)}>
          <option value="asc">Сначала обычные</option>
          <option value="desc">Сначала легендарные</option>
          <option value="quantity">По количеству</option>
        </select>
      </div>
      {people.size>0 && <details className={c.people}>
        <summary>Полученные персонажи · {people.size}</summary>
        <div className={s.people}>
          {Array.from(people,([name,group])=><button className="person" key={name} onClick={event=>{
            event.currentTarget.closest("details")?.removeAttribute("open");
            search(name);
          }}>
            <span><CardFace id={group[0].id} mode="portrait"/></span>
            <span><b>{name}</b><small>Карточек · {group.length}</small></span>
            <span aria-hidden>›</span>
          </button>)}
        </div>
      </details>}
      <div className={s.summary}>
        <span role="status">{slots.length ? `Карточек · ${slots.length}` : "Нет совпадений"}</span>
        {(query || rarity || availability) && <button onClick={()=>{search("");setRarity("");setAvailability("");}}>Сбросить</button>}
      </div>
    </div>
    <div className={gridClass}>
      {slots.map(({card,quantity,known})=>known ? renderCard(card,quantity) :
        <CardBack key={card.id} rarity={card.rarity} label={card.rarityName}/>)}
    </div>
  </>;
}
