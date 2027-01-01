import type { RulesVersion } from "@/lib/battle/v11/cards";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { restLabel } from "@/lib/game/card-rest";
import { cards, displayCard, rarities } from "@/lib/characters";
import type { DeckCard } from "@/lib/battle-client/types";
import { getDeckAddFailure, DECK_MAXIMUM_SIZE, MAX_EPIC, MAX_LEGENDARY, MAX_VERSIONS_PER_CHARACTER } from "@/lib/game/deck-rules";
import { AbilityInfo } from "../ability-card";
import { CardFace, CardStat } from "../card-face";
import { getRarityColor } from "../card-rarity-label";
import ui from "./deck-editor.module.css";
import s from "./lineup.module.css";

const catalog = new Map(cards.map(card => [card.id, card]));

export function rarityStyle(card: DeckCard) {
  return { "--rarity-color": getRarityColor(card.rarity) } as CSSProperties;
}

export function Attributes({ id, rules }: { id: string; rules?: RulesVersion }) {
  const card = displayCard(id, rules);
  if (!card) return null;
  return <span className={s.attributes}>
    <CardStat stat="HP" value={card.stats.hp} />
    <CardStat stat="ATK" value={card.stats.attack} />
    <CardStat stat="SPD" value={card.stats.speed} />
    <span>{card.ability.cost} ОД</span>
  </span>;
}

export function Identity({ card }: { card: DeckCard }) {
  const data = catalog.get(card.id) ?? card;
  return <span className={s.identity}>
    <span>{data.rarityName}</span>
    <strong>{data.name}</strong>
    <small>{data.characterName}</small>
  </span>;
}

type EditableDeck = {
  count: number;
  minimumSize: number;
  maximumSize?: number;
  isReady: boolean;
  cards: (DeckCard & { position: number })[];
  collection: (DeckCard & { quantity: number })[];
};

export type DeckFilters = { query: string; rarity: string; order: string; scroll: number };

export function RestNote({remaining}: {remaining?: number}) {
  return remaining ? <span className={ui.rest}>🔒 {restLabel(remaining)}</span> : null;
}

type Props = {
  initial?: DeckFilters;
  deck: EditableDeck;
  error?: string | null;
  busyId?: string | null;
  onChange: (method: "POST" | "DELETE", id: string) => void;
  onCollection: (filters: DeckFilters) => void;
  onBattle: () => void;
};

function identity({ id, characterId, rarity }: DeckCard) {
  return { cardId: id, characterId, rarity };
}

const reasons = {
  "deck-full": "Колода заполнена",
  "character-limit": "Лимит версий героя",
  "rarity-limit": "Лимит редкости",
  "not-owned": "Нет в коллекции",
};

export function DeckEditor({ deck, busyId, error, onChange, onBattle, onCollection, initial }: Props) {
  const current = deck.cards.map(identity);
  const max = deck.maximumSize ?? DECK_MAXIMUM_SIZE;
  const [query, setQuery] = useState(initial?.query ?? "");
  const [rarity, setRarity] = useState(initial?.rarity ?? "");
  const [order, setOrder] = useState(initial?.order ?? "desc");
  const link = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!initial) return;
    const frame = requestAnimationFrame(() => {
      link.current?.focus({preventScroll:true});
      window.scrollTo({top:initial.scroll,behavior:"instant"});
    });
    return () => cancelAnimationFrame(frame);
  }, [initial]);
  const ready = deck.cards.filter(c => !c.restRemaining).length;
  const rank = (card: DeckCard) => rarities.findIndex(r=>r.id===card.rarity);
  const available = deck.collection.filter(card => card.quantity > 0 &&
    !deck.cards.some(entry => entry.id === card.id));
  const matches = available.filter(card =>
    (!rarity || card.rarity===rarity) && [card.name, card.characterName, card.id, card.rarityName].join(" ").toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a,b)=>(rank(a)-rank(b))*(order==="asc"?1:-1) || a.id.localeCompare(b.id));
  const saving = !!busyId;
  return <div className={s.board}>
    <header className={s.summary}>
      <div className={s.title} role="status">
        <strong>{saving ? "Сохраняем…" : ready < 3 ? "Нужны бойцы" : deck.isReady ? "Готова к PvP" : deck.count < deck.minimumSize
          ? `До PvP ещё ${deck.minimumSize - deck.count}` : "Проверь колоду"}</strong>
        <b>{deck.count}/{max}</b>
      </div>
      <progress aria-label="Заполнение колоды" value={deck.count} max={max}/>
      <div className={ui.slots} role="group" aria-label="Состав колоды" aria-busy={saving}>
        {Array.from({length: Math.max(max, deck.cards.length)}, (_, i) => {
          const card = deck.cards[i];
          if (!card) return <span className={ui.empty} key={i} aria-label={`Свободное место ${i+1}`}>{i+1}</span>;
          const label = `Удалить из колоды: ${card.name} · ${card.characterName} · ${card.rarityName} ${restLabel(card.restRemaining)}`;
          return <button key={card.id} type="button" disabled={saving} style={rarityStyle(card)}
            data-rest={card.restRemaining || undefined} title={label} aria-label={label} onClick={()=>onChange("DELETE", card.id)}>
            <CardFace id={card.id} mode="portrait"/>
            {card.restRemaining ? <small>🔒 {card.restRemaining}</small> : null}
            <span>{card.id}<b>{busyId === card.id ? "…" : "−"}</b></span>
          </button>;
        })}
      </div>
      <p>Готовы к бою: {ready} из {deck.count}. {deck.cards.filter(c=>c.restRemaining).map(c=>
        <span key={c.id}>{c.id} · {restLabel(c.restRemaining)}. </span>)}</p>
      {!!deck.count && <details className={ui.names}>
        <summary>Названия и характеристики</summary>
        {deck.cards.map(card => <div key={card.id} style={rarityStyle(card)}>
          <b>{card.id}</b><RestNote remaining={card.restRemaining}/><Identity card={card}/><Attributes id={card.id}/>
          <AbilityInfo ids={[card.id]} label={card.name}/>
        </div>)}
      </details>}
      <p>PvP · {deck.minimumSize}–{max} карт. До {MAX_VERSIONS_PER_CHARACTER} версий героя, {MAX_LEGENDARY} легендарной и {MAX_EPIC} эпических. В бой выбери троих.</p>
      <button type="button" className={s.gold} disabled={saving} onClick={onBattle}>К выбору боя</button>
    </header>
    {error && <p className={ui.error} role="alert">{error}</p>}
    <div>
      <h3>Доступные карты из коллекции</h3>
      <p>Добавление не расходует копии. «−» вернёт карту в список.</p>
      <div className={ui.search}>
        <input type="search" placeholder="Карта или герой" aria-label="Поиск по карте, герою или редкости"
          value={query} onChange={e=>setQuery(e.target.value)}/>
        <button type="button" ref={link} disabled={saving}
          onClick={()=>onCollection({query,rarity,order,scroll:window.scrollY})}>Просмотреть коллекцию</button>
      </div>
      <div className={ui.filters}>
        <label>Редкость<select value={rarity} onChange={e=>setRarity(e.target.value)}>
          <option value="">Все</option>
          {rarities.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}
        </select></label>
        <label>Сортировка<select value={order} onChange={e=>setOrder(e.target.value)}>
          <option value="desc">Сначала легендарные</option>
          <option value="asc">Сначала обычные</option>
        </select></label>
      </div>
    </div>
    {!matches.length && <p role="status">{!deck.collection.length ? "Открой набор, чтобы получить карты."
      : !available.length ? "Все имеющиеся карты уже в колоде." : "Нет доступных карт с такими фильтрами. Измени поиск или редкость."}</p>}
    <div className={ui.pool} aria-busy={saving}>
      {matches.map(card => {
        const same = deck.cards.some(entry => entry.characterId===card.characterId && entry.rarity===card.rarity);
        const problem = getDeckAddFailure(identity(card),card.quantity,current);
        const reason = same ? "Эта версия уже добавлена" : problem ? reasons[problem] : null;
        const label = busyId===card.id ? "Сохраняем…" : reason ?? "Добавить";
        return <article key={card.id} style={rarityStyle(card)}>
          <CardFace id={card.id} mode="portrait"/>
          <span className={ui.count}>{card.id} · ×{card.quantity}</span>
          <RestNote remaining={card.restRemaining}/>
          <Identity card={card}/><Attributes id={card.id}/>
          <AbilityInfo ids={[card.id]} label={card.name}/>
          <button type="button" disabled={saving || !!reason} aria-label={`${label}: ${card.name}`}
            onClick={()=>onChange("POST",card.id)}>{!reason && !saving && "+ "}{label}</button>
        </article>;
      })}
    </div>
  </div>;
}
