"use client";

import { useId } from "react";
import { CardFace, CardStat } from "@/app/components/card-face";

import { Mark } from "./feedback-view";
import { statusLabel } from "./feedback";
import fx from "./feedback.module.css";
import { effectTone, hpPct } from "@/lib/battle-client/view-model";
import type { BattleFighter } from "@/lib/battle-client/types";

type FighterCardProps = {
  fighter: BattleFighter;
  /** Сейчас ходит этот боец. */
  acting?: boolean;
  /** Можно выбрать этого бойца целью действия. */
  targetable?: boolean;
  /** Уже выбрана цель. */
  chosen?: boolean;
  onSelect?: (uid: string) => void;
};

/**
 * Карточка бойца v1.1: HP, ATK/SPD, щит, защита, эффекты с длительностью и КД.
 * Ничего не считает — показывает то, что пришло с сервера в `BattleView`.
 */
export function FighterCard({ fighter, acting = false, targetable = false, chosen = false, onSelect }: FighterCardProps) {
  const descriptionId = useId();
  const className = [
    "bt-fighter",
    fx.unit,
    acting ? "acting" : "",
    fighter.alive ? "" : "dead",
    targetable ? "target" : "",
    chosen ? "chosen" : "",
  ]
    .filter(Boolean)
    .join(" ");

  const content = (
    <>
      <span className="bt-portrait">
        <CardFace id={fighter.cardId} mode="portrait" />
        {acting && <span className="bt-turn-mark">Ход</span>}
        {(targetable || chosen) && (
          <span className="bt-aim" aria-hidden="true">{chosen ? "✓" : "◎"}</span>
        )}
      </span>
      <span className={fx.sparks} data-sparks="" aria-hidden="true"/>
      <span className={fx.flash} data-flash="" aria-hidden="true" />
      <span className="bt-fighter-name">{fighter.name}</span>
      <span className="bt-fighter-role">{fighter.ability.category}</span>
      <div
        className={`bt-hp${hpPct(fighter) <= 30 ? " low" : ""}`}
        role="progressbar"
        aria-valuenow={fighter.hp}
        aria-valuemin={0}
        aria-valuemax={fighter.maxHp}
        aria-label={`Здоровье: ${fighter.hp} из ${fighter.maxHp}`}
      >
        <i style={{ width: `${hpPct(fighter)}%` }} />
      </div>
      <div className="bt-nums">
        <CardStat stat="HP" value={fighter.hp} max={fighter.maxHp} />
        <span className="bt-shield" role="img" aria-label={`Щит: ${fighter.shield}`}><Mark tone="shield"/> {fighter.shield}</span>
      </div>
      <div className="bt-nums">
        <CardStat stat="ATK" value={fighter.atk} />
        <CardStat stat="SPD" value={fighter.spd} />
      </div>
      {fighter.defending && <span className="bt-effect buff"><Mark tone="guard"/> Защита −30%</span>}
      {fighter.ability.remaining > 0 && (
        <span className="bt-effect">КД способности {fighter.ability.remaining}</span>
      )}
      {!fighter.alive && <span className="bt-effect debuff">Выбыл</span>}
      {fighter.effects.length > 0 && (
        <div className="bt-effects">
          {fighter.effects.map((effect) => (
            <span
              key={effect.id}
              className={`bt-effect ${effectTone(effect)}`}
              title={statusLabel(effect)}
            >
              <Mark tone={effect.id}/> {statusLabel(effect)}
            </span>
          ))}
        </div>
      )}
    </>
  );

  if (targetable && onSelect) {
    return (
      <button
        type="button"
        data-fighter={fighter.uid} className={className}
        onClick={() => onSelect(fighter.uid)}
        aria-pressed={chosen}
        aria-describedby={descriptionId}
        aria-label={`Выбрать целью: ${fighter.name}`}
      >
        {content}
        <span hidden id={descriptionId}>{[
          `HP ${fighter.hp} из ${fighter.maxHp}, щит ${fighter.shield}, ATK ${fighter.atk}, SPD ${fighter.spd}`,
          fighter.defending && "Защита",
          fighter.ability.remaining > 0 && `КД ${fighter.ability.remaining}`,
          ...fighter.effects.map(statusLabel),
        ].filter(Boolean).join(", ")}</span>
      </button>
    );
  }

  return (
    <div data-fighter={fighter.uid} className={className} aria-label={`${fighter.name}: ${fighter.hp} из ${fighter.maxHp} HP`}>
      {content}
    </div>
  );
}
