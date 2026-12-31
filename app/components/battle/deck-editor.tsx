import type { CSSProperties } from "react";
import { cards } from "@/lib/characters";
import type { DeckCard } from "@/lib/battle-client/types";
import { getDeckAddFailure, DECK_MAXIMUM_SIZE, MAX_EPIC, MAX_LEGENDARY, MAX_VERSIONS_PER_CHARACTER } from "@/lib/game/deck-rules";
import { CardFace, CardStat } from "../card-face";
import { getRarityColor } from "../card-rarity-label";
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

export function DeckEditor({ deck, busyId, error, onChange, onBattle }: Props) {
  const current = deck.cards.map(identity);
  const max = deck.maximumSize ?? DECK_MAXIMUM_SIZE;
  return <div className={s.board}>
    <header className={s.summary}>
      <div className={s.title} role="status">
        <strong>{deck.isReady ? "Готова к бою" : deck.count < deck.minimumSize
          ? `До PvP ещё ${deck.minimumSize - deck.count}` : "Проверь колоду"}</strong>
        <b>{deck.count}/{max}</b>
      </div>
      <progress aria-label="Заполнение колоды" value={deck.count} max={max}/>
      <p>Минимум для PvP — {deck.minimumSize}. Версий героя — до {MAX_VERSIONS_PER_CHARACTER}, легендарных карт — до {MAX_LEGENDARY}, эпических — до {MAX_EPIC}.</p>
      <button type="button" className={s.gold} disabled={!!busyId} onClick={onBattle}>К выбору боя</button>
      {error && <p role="alert">{error}</p>}
    </header>
    <h3>Состав колоды</h3>
    {!deck.cards.length && <p>В колоде пока нет карточек.</p>}
    <div className={s.list}>
      {deck.cards.map(card => <article key={card.id} className="game-card" style={rarityStyle(card)}>
        <div><CardFace id={card.id} mode="portrait"/><small>№ {card.position}</small></div>
        <div><Identity card={card}/><Attributes id={card.id}/></div>
        <button type="button" disabled={!!busyId} aria-label={`Удалить: ${card.name}`}
          onClick={()=>onChange("DELETE",card.id)}>Удалить</button>
      </article>)}
    </div>
    <h3>Мои карточки</h3>
    {!deck.collection.length && <p>Сначала получи карточки, открывая наборы.</p>}
    <div className={s.list}>
      {deck.collection.map(card => {
        const included = deck.cards.some(entry => entry.id === card.id);
        const same = deck.cards.some(entry => entry.characterId===card.characterId && entry.rarity===card.rarity);
        const problem = getDeckAddFailure(identity(card),card.quantity,current);
        const reason = included ? "Уже в колоде" : same ? "Эта версия уже добавлена" : problem ? reasons[problem] : null;
        const label = busyId===card.id ? "Сохраняем…" : reason ?? "Добавить";
        return <article key={card.id} className="game-card" style={rarityStyle(card)}>
          <div><CardFace id={card.id} mode="portrait"/><small>В коллекции: {card.quantity}</small></div>
          <div><Identity card={card}/><Attributes id={card.id}/></div>
          <button type="button" disabled={!!busyId || !!reason} aria-label={`${label}: ${card.name}`}
            onClick={()=>onChange("POST",card.id)}>{label}</button>
        </article>;
      })}
    </div>
  </div>;
}
