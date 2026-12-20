"use client";

import { useMemo } from "react";
import { resultModel } from "@/lib/battle-client/view-model";
import type { BattleStats, BattleView } from "@/lib/battle-client/types";

type BattleResultProps = {
  view: BattleView;
  stats: BattleStats | null;
  busy: boolean;
  onAgain: () => void;
  onHub: () => void;
  onHome: () => void;
};

/**
 * Итог боя: победа/поражение/ничья, начисленный опыт и что делать дальше.
 * Если опыт не начислен (дневной лимит, отмена, истечение) — это сказано прямо.
 */
export function BattleResult({ view, stats, busy, onAgain, onHub, onHome }: BattleResultProps) {
  const result = useMemo(() => resultModel(view, stats?.dailyCap), [view, stats?.dailyCap]);
  const xpLeft = stats ? Math.max(0, stats.dailyCap - stats.xpToday) : null;

  return (
    <div className="bt">
      <div className={`bt-card bt-result ${result.tone}`}>
        <div className="bt-kicker">{result.subtitle}</div>
        <h2>{result.title}</h2>

        {result.reward ? (
          <div>
            <div className="xp">+{result.reward.amount} XP</div>
            <small className="bt-muted">Всего опыта: {result.reward.totalXp}</small>
          </div>
        ) : (
          <div className="xp zero">Без опыта</div>
        )}

        {result.note && (
          <p className="bt-muted" style={{ margin: 0, fontSize: 12, maxWidth: 420 }}>
            {result.note}
          </p>
        )}

        {result.details.length > 0 && (
          <div className="bt-details">
            {result.details.map((line) => (
              <span key={line}>{line}</span>
            ))}
          </div>
        )}

        {xpLeft !== null && (
          <small className="bt-muted">
            Опыт за сегодня: {stats?.xpToday ?? 0} / {stats?.dailyCap ?? 0} (UTC) · до лимита {xpLeft}
          </small>
        )}

        <div className="bt-row" style={{ justifyContent: "center", marginTop: 6 }}>
          <button type="button" className="bt-btn primary" onClick={onAgain} disabled={busy}>
            {busy ? "Готовим бой…" : "Ещё бой"}
          </button>
          <button type="button" className="bt-btn" onClick={onHub} disabled={busy}>
            На арену
          </button>
          <button type="button" className="bt-btn ghost" onClick={onHome} disabled={busy}>
            В игру
          </button>
        </div>
      </div>
    </div>
  );
}
