"use client";

import type { FighterViewModel } from "@/lib/battle-client/view-model";

type FighterCardProps = {
  fighter: FighterViewModel;
  /** Можно выбрать этого бойца целью действия. */
  targetable?: boolean;
  /** Уже выбрана цель. */
  chosen?: boolean;
  onSelect?: (uid: string) => void;
};

/**
 * Карточка бойца: HP, щит, эффекты, перезарядка и состояния.
 * Ничего не считает — показывает то, что пришло с сервера в `BattleView`.
 */
export function FighterCard({ fighter, targetable = false, chosen = false, onSelect }: FighterCardProps) {
  const className = [
    "bt-fighter",
    fighter.isActing ? "acting" : "",
    fighter.alive ? "" : "dead",
    targetable ? "target" : "",
    chosen ? "chosen" : "",
  ]
    .filter(Boolean)
    .join(" ");

  const content = (
    <>
      <span className="bt-fighter-name">{fighter.name}</span>
      <span className="bt-fighter-role">{fighter.roleName}</span>
      <div
        className={`bt-hp${fighter.hpPct <= 30 ? " low" : ""}`}
        role="progressbar"
        aria-valuenow={fighter.hp}
        aria-valuemin={0}
        aria-valuemax={fighter.maxHp}
        aria-label={`Здоровье: ${fighter.hp} из ${fighter.maxHp}`}
      >
        <i style={{ width: `${fighter.hpPct}%` }} />
      </div>
      <div className="bt-nums">
        <span>
          {fighter.hp}/{fighter.maxHp}
        </span>
        <span className="bt-shield">🛡 {fighter.shield}</span>
      </div>
      {fighter.cooldown > 0 && <span className="bt-effect">Перезарядка {fighter.cooldown}</span>}
      {!fighter.alive && <span className="bt-effect debuff">Выбыл</span>}
      {fighter.effects.length > 0 && (
        <div className="bt-effects">
          {fighter.effects.map((effect) => (
            <span
              key={effect.id}
              className={`bt-effect ${effect.kind}`}
              title={`${effect.description} Осталось ходов: ${effect.turns}.`}
            >
              {effect.name} · {effect.turns}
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
        className={className}
        onClick={() => onSelect(fighter.uid)}
        aria-pressed={chosen}
        aria-label={`Выбрать целью: ${fighter.name}`}
      >
        {content}
      </button>
    );
  }

  return (
    <div className={className} aria-label={`${fighter.name}: ${fighter.hp} из ${fighter.maxHp} HP`}>
      {content}
    </div>
  );
}
