"use client";

import { CardFace } from "@/app/components/card-face";

import { useMemo } from "react";
import { CardRarityLabel, getRarityColor } from "@/app/components/card-rarity-label";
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
  const deckLong = deck !== null && deck.count > (deck.maximumSize ?? 10);

  return (
    <div className="bt">
      <div className="bt-card">
        <div className="bt-title">
          <div>
            <div className="bt-kicker">{title}</div>
            <h2>Состав на бой</h2>
          </div>
          <span className="bt-effect">
            {selected.length}/{TEAM_SIZE}
          </span>
        </div>
        <p className="bt-muted" style={{ margin: "6px 0 0", fontSize: 12 }}>
          {subtitle}
        </p>

        <div className="bt-slots" style={{ marginTop: 12 }}>
          {selected.map((card) => (
            <div className="bt-slot filled" key={card.id} style={{ ["--rarity-color" as string]: getRarityColor(card.rarity) }}>
              <CardFace id={card.id} mode="portrait" />
              <CardRarityLabel rarityId={card.rarity} label={card.rarityName} />
              <b>{card.name}</b>
              <small>{card.characterName}</small>
              <button type="button" className="bt-slot-exit" onClick={() => onToggle(card)} disabled={busy}>
                Убрать
              </button>
            </div>
          ))}
          {Array.from({ length: slots }).map((_, index) => (
            <div className="bt-slot" key={`empty-${index}`}>
              Свободный слот
            </div>
          ))}
        </div>

        <div className="bt-hints" style={{ marginTop: 10 }}>
          <span className={`bt-hint ${problem ? "bad" : "good"}`}>
            {problem ?? "Состав готов: три карты, не больше двух версий персонажа."}
          </span>
          <span className="bt-hint">
            Колода: 6–10 карт · не больше 2 версий персонажа · не больше 1 легендарной и 2 эпических карт.
          </span>
        </div>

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

        <div className="bt-row" style={{ marginTop: 12 }}>
          <button
            type="button"
            className="bt-btn primary"
            onClick={onConfirm}
            disabled={busy || problem !== null || loading || deckShort}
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

      <div className="bt-card">
        <div className="bt-kicker">Колода{deck ? ` · ${deck.count} карт` : ""}</div>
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
          <div className="bt-deck">
            {deck.cards.map((card) => {
              const isSelected = selectedIds.has(card.id);
              const reason = isSelected ? null : addToRosterProblem(selected, card);
              return (
                <button
                  type="button"
                  key={card.id}
                  className={`bt-deck-card${isSelected ? " selected" : ""}`}
                  style={{ ["--rarity-color" as string]: getRarityColor(card.rarity) }}
                  onClick={() => onToggle(card)}
                  disabled={busy || reason !== null}
                  title={reason ?? undefined}
                  aria-pressed={isSelected}
                >
                  <CardFace id={card.id} />
                  <CardRarityLabel rarityId={card.rarity} label={card.rarityName} />
                  <b>{card.name}</b>
                  <small>{card.characterName}</small>
                  {reason && <small>{reason}</small>}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
