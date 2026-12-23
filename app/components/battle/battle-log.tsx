"use client";

import { logText } from "@/lib/battle-client/view-model";
import type { BattleLogEntry } from "@/lib/battle-client/types";

type BattleLogProps = {
  entries: BattleLogEntry[];
  names: Record<string, string>;
};

/**
 * Журнал боя — производные события с сервера (этап 4.1).
 * Новые записи объявляются через `aria-live`, чтобы скринридер не терял ход боя.
 */
export function BattleLog({ entries, names }: BattleLogProps) {
  const recent = [...entries].reverse();

  return (
    <div className="bt-card tight">
      <div className="bt-kicker">Журнал боя</div>
      {recent.length === 0 ? (
        <p className="bt-muted" style={{ margin: "8px 0 0", fontSize: 12 }}>
          Пока тихо: первый ход ещё впереди.
        </p>
      ) : (
        <div className="bt-log" aria-live="polite" aria-relevant="additions">
          {recent.map((entry, index) => (
            <div className="bt-log-row" key={`${entry.round}-${entry.turn}-${index}`}>
              <span className="n">{entry.turn}</span>
              <span>{logText(entry, names)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
