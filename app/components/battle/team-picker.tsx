"use client";

import type { RulesVersion } from "@/lib/battle/v11/cards";
import { AbilityInfo } from "../ability-card";
import { CardFace } from "@/app/components/card-face";

import { displayCard, rarities } from "@/lib/characters";
import ui from "./deck-editor.module.css";
import { useMemo, useState } from "react";
import { Attributes, Identity, rarityStyle } from "./deck-editor";
import s from "./lineup.module.css";
import { addToRosterProblem, emptySlots, rosterProblem, TEAM_SIZE } from "@/lib/battle-client/roster";
import type { DeckCard, DeckSnapshot } from "@/lib/battle-client/types";

type TeamPickerProps = {
  rules?: RulesVersion;
  title: string;
  subtitle: string;
  deck: Pick<DeckSnapshot, "cards" | "count"> | null;
  loading: boolean;
  error: string | null;
  selected: DeckCard[];
  busy: boolean;
  actionError: string | null;
  confirmLabel: string;
  previous?: string[];
  onRepeat?: (cards: DeckCard[]) => void;
  onToggle: (card: DeckCard) => void;
  onConfirm: () => void;
  onCancel: () => void;
  onReload: () => void;
  onCollection: () => void;
};

export function TeamPicker({
  rules,
  title,
  subtitle,
  deck,
  loading,
  error,
  selected,
  busy,
  actionError,
  confirmLabel,
  previous = [], onRepeat,
  onToggle,
  onConfirm,
  onCancel,
  onReload,
  onCollection,
}: TeamPickerProps) {
  const titleOf = (card: DeckCard) => displayCard(card.id, rules)?.name ?? card.name;
  const problem = useMemo(() => rosterProblem(selected), [selected]);
  const selectedIds = useMemo(() => new Set(selected.map((card) => card.id)), [selected]);
  const slots = emptySlots(selected);
  const [query, setQuery] = useState("");
  const [rarity, setRarity] = useState("");
  const [order, setOrder] = useState("desc");
  const available = (deck?.cards ?? []).filter(c => c.quantity !== 0);
  const ready = available.filter(c => !c.restRemaining);
  const prior = previous.flatMap(id => available.filter(c => c.id === id));
  const repeatProblem = prior.length !== TEAM_SIZE ? "Не все карты в наличии" : rosterProblem(prior);
  const rank = (card: DeckCard) => rarities.findIndex(r=>r.id===card.rarity);
  const matches = available.filter(card =>
    (!rarity || card.rarity===rarity) && [titleOf(card), card.characterName, card.id, card.rarityName].join(" ").toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a,b)=>(rank(a)-rank(b))*(order==="asc"?1:-1) || a.id.localeCompare(b.id));

  return (
    <div className={`bt ${s.board}`}>
      <div className={s.summary}>
        <div className={s.label}>{title}</div>
        <div className={s.title}>
          <h2>Состав на бой</h2>
          <b aria-live="polite" aria-label="Выбрано карт">{selected.length}/{TEAM_SIZE}</b>
        </div>
        <p>{subtitle}</p>
        {deck && <p role="status">Готовы к бою: {ready.length} из {available.length}.
          {ready.length < TEAM_SIZE && " Для боя нужны три разные карты без отдыха. Проверь коллекцию или открой набор."}</p>}
        <div className={`bt-slots ${s.slots}`}>
          {selected.map(card => (
            <button key={card.id} type="button" className="bt-slot filled" style={rarityStyle(card)}
              aria-label={`Убрать: ${titleOf(card)}`} onClick={()=>onToggle(card)} disabled={busy}>
              <CardFace rules={rules} id={card.id} mode="portrait"/>
              <strong>{titleOf(card)}</strong>
              <span className="bt-slot-exit">Убрать</span>
            </button>
          ))}
          {Array.from({length:slots},(_,index)=>(
            <div key={index} className="bt-slot">
              <span aria-hidden="true">◇</span>
              Место {selected.length+index+1}
            </div>
          ))}
        </div>
        <p role="status" className={s.hint}>{problem ?? "Тройка собрана"}</p>
        {previous.length === TEAM_SIZE && deck && onRepeat && <>
          <button className="bt-btn" type="button" disabled={busy || loading || !!repeatProblem}
            onClick={() => onRepeat(prior)}>Повторить прошлый состав</button>
          {repeatProblem && <p>Повтор недоступен · {repeatProblem}</p>}
        </>}
        {actionError && (
          <div className="bt-error" role="alert" style={{ marginTop: 10 }}>
            <span>{actionError}</span>
          </div>
        )}

        <div className={s.actions}>
          <button
            type="button"
            className={`bt-btn primary ${s.gold}`}
            onClick={onConfirm}
            disabled={busy || problem !== null || loading || !deck || selected.some(c => !available.some(d => d.id === c.id && !d.restRemaining))}
          >
            {busy ? "Готовим бой…" : confirmLabel}
          </button>
          <button type="button" className="bt-btn ghost" onClick={onCancel} disabled={busy}>
            Назад
          </button>
          <button type="button" className="bt-btn ghost" onClick={onCollection} disabled={busy}>
            Коллекция
          </button>
        </div>
      </div>

      <div>
        <h3>Бойцы из коллекции · {matches.length}</h3>
        <p>До двух версий героя, одной легендарной и двух эпических карт. Повторное нажатие снимает карту. Редкие отдыхают 1 бой, эпические и легендарные — 2. Отдых общий для PvE и PvP. Сдача и техпоражение не восстанавливают карты.</p>
        {loading && !deck ? (
          <p className="bt-muted">Загружаем коллекцию…</p>
        ) : error && !deck ? (
          <div className="bt-error" role="status">
            <span>{error}</span>
            <button type="button" className="bt-btn" onClick={onReload} style={{ marginTop: 8 }}>
              Загрузить снова
            </button>
          </div>
        ) : !available.length ? (
          <p>В наличии пока нет карт. Открой набор, чтобы получить бойцов.</p>
        ) : <>
          <div className={ui.search}>
            <input type="search" aria-label="Поиск бойца" placeholder="Имя, карта или ID"
              value={query} onChange={e => setQuery(e.target.value)}/>
            <button type="button" onClick={() => {setQuery(""); setRarity("");}}>Сбросить</button>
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
          {!matches.length && <p role="status">Нет совпадений. Измени поиск или редкость.</p>}
          <div className={s.grid}>
            {matches.map((card) => {
              const isSelected = selectedIds.has(card.id);
              const reason = isSelected ? null : addToRosterProblem(selected, card);
              return (
                <div className={s.item} key={card.id}>
                <button
                  type="button"
                  className={`bt-deck-card${isSelected ? " selected" : ""}`}
                  style={rarityStyle(card)} data-rest={card.restRemaining || undefined}
                  onClick={() => onToggle(card)}
                  disabled={busy || loading || !!card.restRemaining || reason !== null}
                  title={reason ?? undefined}
                  aria-pressed={isSelected}
                >
                  <CardFace rules={rules} id={card.id} />
                  <span>×{card.quantity ?? 1}</span>
                  <Identity card={card} rules={rules}/>
                  <Attributes rules={rules} id={card.id}/>
                  <span className={s.pick}>{isSelected ? "✓ В составе" : reason ?? "+ Выбрать"}</span>
                </button>
                <AbilityInfo rules={rules} ids={[card.id]} label={titleOf(card)}/>
                </div>
              );
            })}
          </div>
        </>}
      </div>
    </div>
  );
}
