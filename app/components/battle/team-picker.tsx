"use client";

import { useMemo } from "react";
import { CardRarityLabel, getRarityColor } from "@/app/components/card-rarity-label";
import { RULES } from "@/lib/battle/config";
import { addToRosterProblem, emptySlots, rosterProblem, roleOf } from "@/lib/battle-client/roster";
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
  onToggle: (card: DeckCard) => void;
  onConfirm: () => void;
  onCancel: () => void;
  onReload: () => void;
  onOpenDeck: () => void;
};

const ROLE_LABEL: Record<string, string> = {
  striker: "Штурмовик",
  guardian: "Хранитель",
  seer: "Провидец",
};

/**
 * Выбор трёх карт из колоды на бой.
 *
 * Источник — реальная колода игрока (`GET /api/game/deck`), состав ограничен
 * утверждёнными правилами (`RULES.teamSize`, `RULES.maxPerRole`). Подсказки
 * локальные, но окончательную проверку делает сервер при создании боя.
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
  onToggle,
  onConfirm,
  onCancel,
  onReload,
  onOpenDeck,
}: TeamPickerProps) {
  const problem = useMemo(() => rosterProblem(selected), [selected]);
  const selectedIds = useMemo(() => new Set(selected.map((card) => card.id)), [selected]);
  const slots = emptySlots(selected);

  return (
    <div className="bt">
      <div className="bt-card">
        <div className="bt-title">
          <div>
            <div className="bt-kicker">{title}</div>
            <h2>Состав на бой</h2>
          </div>
          <span className="bt-effect">
            {selected.length}/{RULES.teamSize}
          </span>
        </div>
        <p className="bt-muted" style={{ margin: "6px 0 0", fontSize: 12 }}>
          {subtitle}
        </p>

        <div className="bt-slots" style={{ marginTop: 12 }}>
          {selected.map((card) => (
            <div className="bt-slot filled" key={card.id} style={{ ["--rarity-color" as string]: getRarityColor(card.rarity) }}>
              <CardRarityLabel rarityId={card.rarity} label={card.rarityName} />
              <b>{card.name}</b>
              <small>{card.characterName}</small>
              <small>{ROLE_LABEL[roleOf(card.characterId) ?? ""] ?? ""}</small>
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
            {problem ?? "Состав готов: три разных персонажа, роли в пределах правил."}
          </span>
          <span className="bt-hint">Только карты из колоды · не больше двух карт одной роли · три разных персонажа.</span>
        </div>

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
            disabled={busy || problem !== null || loading}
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
            <small className="bt-muted">
              Собери колоду — минимум {deck?.minimumSize ?? 15} карт, иначе бой не собрать.
            </small>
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
                  <CardRarityLabel rarityId={card.rarity} label={card.rarityName} />
                  <b>{card.name}</b>
                  <small>{card.characterName}</small>
                  <small>{ROLE_LABEL[roleOf(card.characterId) ?? ""] ?? ""}</small>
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
