"use client";

import { AbilityInfo } from "../ability-card";
import { CardFace } from "@/app/components/card-face";

import { useMemo } from "react";
import { Attributes, Identity, rarityStyle } from "./deck-editor";
import s from "./lineup.module.css";
import { addToRosterProblem, emptySlots, rosterProblem, TEAM_SIZE } from "@/lib/battle-client/roster";
import type { DeckCard, DeckSnapshot } from "@/lib/battle-client/types";

type TeamPickerProps = {
  title: string;
  subtitle: string;
  deck: DeckSnapshot | null;
  loading: boolean;
  error: string | null;
  selected: DeckCard[];
  busy: boolean;
  actionError: string | null;
  confirmLabel: string;
  /** Минимум карт в колоде для выбранного режима (PvP — 6). */
  deckMinimum: number;
  onToggle: (card: DeckCard) => void;
  onConfirm: () => void;
  onCancel: () => void;
  onReload: () => void;
  onOpenDeck: () => void;
};

/**
 * Выбор трёх карт из колоды на бой v1.1.
 *
 * Источник — реальная колода игрока (`GET /api/game/deck`). Правила колоды
 * (6–10 карт, ≤2 версии персонажа, ≤1 легендарная, ≤2 эпические) проверяет
 * сервер при добавлении карт; здесь показывается готовность колоды и
 * композиция состава. Окончательную проверку боя всё равно делает сервер.
 */
export function TeamPicker({
  title,
  subtitle,
  deck,
  loading,
  error,
  selected,
  busy,
  actionError,
  confirmLabel,
  deckMinimum,
  onToggle,
  onConfirm,
  onCancel,
  onReload,
  onOpenDeck,
}: TeamPickerProps) {
  const problem = useMemo(() => rosterProblem(selected), [selected]);
  const selectedIds = useMemo(() => new Set(selected.map((card) => card.id)), [selected]);
  const slots = emptySlots(selected);
  const deckShort = deck !== null && deck.count < deckMinimum;
  const ready = deck?.cards.filter(card => !card.restRemaining).length ?? 0;
  const deckLong = deck !== null && deck.count > (deck.maximumSize ?? 10);

  return (
    <div className={`bt ${s.board}`}>
      <div className={s.summary}>
        <div className={s.label}>{title}</div>
        <div className={s.title}>
          <h2>Состав на бой</h2>
          <b aria-live="polite" aria-label="Выбрано карт">{selected.length}/{TEAM_SIZE}</b>
        </div>
        <p>{subtitle}</p>
        {deck && <p role="status">Готовы к бою: {ready} из {deck.count}.
          {ready < TEAM_SIZE && " Недостаточно готовых карт. Измени колоду."}</p>}
        <div className={`bt-slots ${s.slots}`}>
          {selected.map(card => (
            <button key={card.id} type="button" className="bt-slot filled" style={rarityStyle(card)}
              aria-label={`Убрать: ${card.name}`} onClick={()=>onToggle(card)} disabled={busy}>
              <CardFace id={card.id} mode="portrait"/>
              <strong>{card.name}</strong>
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
        {deckShort && (
          <div className="bt-banner warning" style={{ marginTop: 10 }}>
            <div>
              <b>Для этого режима нужно минимум {deckMinimum} карт в колоде</b>
              <small>
                Сейчас {deck?.count ?? 0}. Добавь карты в «Моей колоде» — бой начнётся, когда колода будет готова.
              </small>
            </div>
            <button type="button" className="bt-btn" onClick={onOpenDeck} disabled={busy}>
              Собрать колоду
            </button>
          </div>
        )}

        {deckLong && (
          <div className="bt-banner warning" style={{ marginTop: 10 }}>
            <div>
              <b>В колоде больше {deck?.maximumSize ?? 10} карт</b>
              <small>Убери лишние карты в «Моей колоде», чтобы играть по правилам v1.1.</small>
            </div>
            <button type="button" className="bt-btn" onClick={onOpenDeck} disabled={busy}>
              Открыть колоду
            </button>
          </div>
        )}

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
            disabled={busy || problem !== null || loading || deckShort || deckLong || !deck || selected.some(c => !deck.cards.some(d => d.id === c.id && !d.restRemaining))}
          >
            {busy ? "Готовим бой…" : confirmLabel}
          </button>
          <button type="button" className="bt-btn ghost" onClick={onCancel} disabled={busy}>
            Назад
          </button>
          <button type="button" className="bt-btn ghost" onClick={onOpenDeck} disabled={busy}>
            Изменить колоду
          </button>
        </div>
      </div>

      <div>
        <h3>Колода{deck ? ` · ${deck.count}` : ""}</h3>
        {!!deck?.cards.length && <AbilityInfo ids={deck.cards.map(c=>c.id)} label="карты колоды"/>}
        <p>До двух версий героя. Повторное нажатие снимает карту. Редкие отдыхают 1 бой, эпические и легендарные — 2. Отдых общий для PvE и PvP. Сдача и техпоражение не восстанавливают карты.</p>
        {loading && !deck ? (
          <p className="bt-muted">Загружаем колоду…</p>
        ) : error && !deck ? (
          <div className="bt-error" role="status">
            <span>{error}</span>
            <button type="button" className="bt-btn" onClick={onReload} style={{ marginTop: 8 }}>
              Загрузить снова
            </button>
          </div>
        ) : !deck || deck.cards.length === 0 ? (
          <div className="bt-guest">
            <b>В колоде пока нет карт</b>
            <small className="bt-muted">Добавь карточки в колоду — для боя нужно выбрать трёх бойцов.</small>
            <button type="button" className="bt-btn primary" onClick={onOpenDeck} disabled={busy}>
              Собрать колоду
            </button>
          </div>
        ) : (
          <div className={`bt-deck ${s.grid}`}>
            {deck.cards.map((card) => {
              const isSelected = selectedIds.has(card.id);
              const reason = isSelected ? null : addToRosterProblem(selected, card);
              return (
                <button
                  type="button"
                  key={card.id}
                  className={`bt-deck-card${isSelected ? " selected" : ""}`}
                  style={rarityStyle(card)} data-rest={card.restRemaining || undefined}
                  onClick={() => onToggle(card)}
                  disabled={busy || loading || !!card.restRemaining || reason !== null}
                  title={reason ?? undefined}
                  aria-pressed={isSelected}
                >
                  <CardFace id={card.id} />
                  <Identity card={card}/>
                  <Attributes id={card.id}/>
                  <span className={s.pick}>{isSelected ? "✓ В составе" : reason ?? "+ Выбрать"}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
