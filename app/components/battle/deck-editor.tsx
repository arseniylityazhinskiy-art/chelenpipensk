import { useState, type CSSProperties } from "react";
import { cards } from "@/lib/characters";
import type { DeckCard } from "@/lib/battle-client/types";
import { getDeckAddFailure, DECK_MAXIMUM_SIZE, MAX_EPIC, MAX_LEGENDARY, MAX_VERSIONS_PER_CHARACTER } from "@/lib/game/deck-rules";
import { CardFace, CardStat } from "../card-face";
import { getRarityColor } from "../card-rarity-label";
import ui from "./deck-editor.module.css";
import s from "./lineup.module.css";

const catalog = new Map(cards.map(card => [card.id, card]));

export function rarityStyle(card: DeckCard) {
  return { "--rarity-color": getRarityColor(card.rarity) } as CSSProperties;
}

export function Attributes({ id }: { id: string }) {
  const card = catalog.get(id);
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

type Props = {
  deck: EditableDeck;
  error?: string | null;
  busyId?: string | null;
  onChange: (method: "POST" | "DELETE", id: string) => void;
  onCollection: () => void;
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

export function DeckEditor({ deck, busyId, error, onChange, onBattle, onCollection }: Props) {
  const current = deck.cards.map(identity);
  const max = deck.maximumSize ?? DECK_MAXIMUM_SIZE;
  const [query, setQuery] = useState("");
  const available = deck.collection.filter(card => card.quantity > 0 &&
    !deck.cards.some(entry => entry.id === card.id));
  const matches = available.filter(card =>
    [card.name, card.characterName, card.id, card.rarityName].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  const saving = !!busyId;
  return <div className={s.board}>
    <header className={s.summary}>
      <div className={s.title} role="status">
        <strong>{saving ? "Сохраняем…" : deck.isReady ? "Готова к PvP" : deck.count < deck.minimumSize
          ? `До PvP ещё ${deck.minimumSize - deck.count}` : "Проверь колоду"}</strong>
        <b>{deck.count}/{max}</b>
      </div>
      <progress aria-label="Заполнение колоды" value={deck.count} max={max}/>
      <div className={ui.slots} role="group" aria-label="Состав колоды" aria-busy={saving}>
        {Array.from({length: Math.max(max, deck.cards.length)}, (_, i) => {
          const card = deck.cards[i];
          if (!card) return <span className={ui.empty} key={i} aria-label={`Свободное место ${i+1}`}>{i+1}</span>;
          const label = `Удалить из колоды: ${card.name} · ${card.characterName} · ${card.rarityName}`;
          return <button key={card.id} type="button" disabled={saving} style={rarityStyle(card)}
            title={label} aria-label={label} onClick={()=>onChange("DELETE", card.id)}>
            <CardFace id={card.id} mode="portrait"/>
            <span>{card.id}<b>{busyId === card.id ? "…" : "−"}</b></span>
          </button>;
        })}
      </div>
      {!!deck.count && <details className={ui.names}>
        <summary>Названия и характеристики</summary>
        {deck.cards.map(card => <div key={card.id} style={rarityStyle(card)}>
          <b>{card.id}</b><Identity card={card}/><Attributes id={card.id}/>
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
        <button type="button" onClick={onCollection}>Вся коллекция</button>
      </div>
    </div>
    {!matches.length && <p role="status">{!deck.collection.length ? "Открой набор, чтобы получить карты."
      : !available.length ? "Все имеющиеся карты уже в колоде." : "По запросу ничего не найдено."}</p>}
    <div className={ui.pool} aria-busy={saving}>
      {matches.map(card => {
        const same = deck.cards.some(entry => entry.characterId===card.characterId && entry.rarity===card.rarity);
        const problem = getDeckAddFailure(identity(card),card.quantity,current);
        const reason = same ? "Эта версия уже добавлена" : problem ? reasons[problem] : null;
        const label = busyId===card.id ? "Сохраняем…" : reason ?? "Добавить";
        return <article key={card.id} style={rarityStyle(card)}>
          <CardFace id={card.id} mode="portrait"/>
          <span className={ui.count}>{card.id} · ×{card.quantity}</span>
          <Identity card={card}/><Attributes id={card.id}/>
          <button type="button" disabled={saving || !!reason} aria-label={`${label}: ${card.name}`}
            onClick={()=>onChange("POST",card.id)}>{!reason && !saving && "+ "}{label}</button>
        </article>;
      })}
    </div>
  </div>;
}
