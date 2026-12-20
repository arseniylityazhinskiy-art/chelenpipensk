"use client";

import { useMemo, useState } from "react";
import { arenaModel, fighterNames } from "@/lib/battle-client/view-model";
import type { BattleActionKind, BattleView } from "@/lib/battle-client/types";
import { FighterCard } from "./fighter-card";
import { BattleLog } from "./battle-log";

type BattleArenaProps = {
  view: BattleView;
  busy: boolean;
  error: string | null;
  hint: string | null;
  onMove: (action: BattleActionKind, target?: string) => void;
  onResign: () => void;
  onRefresh: () => void;
};

/**
 * Арена: шесть бойцов, очередь хода, выбор действия и цели, журнал.
 *
 * Клиент ничего не считает: цели, доступность способности и очередь приходят в
 * `view.turn`, ход уходит как намерение (`action` + `target`). Пока запрос в
 * пути, кнопки заблокированы — двойной тап не создаст второй ход.
 */
export function BattleArena({ view, busy, error, hint, onMove, onResign, onRefresh }: BattleArenaProps) {
  const model = useMemo(() => arenaModel(view), [view]);
  const names = useMemo(() => fighterNames(view), [view]);
  // Выбор привязан к номеру хода: на новом ходе он просто перестаёт действовать,
  // поэтому сбрасывать его через эффект не нужно.
  const [selection, setSelection] = useState<{
    turnNo: number;
    action: BattleActionKind | null;
    target: string | null;
  }>({ turnNo: view.turnNo, action: null, target: null });

  const active =
    selection.turnNo === view.turnNo ? selection : { turnNo: view.turnNo, action: null, target: null };
  const action = active.action;
  const allowed = action === "special" ? model.targets.special : model.targets.basic;
  const chosenTarget = active.target && allowed.includes(active.target) ? active.target : null;

  const chooseAction = (next: BattleActionKind) => {
    if (busy || !model.myTurn) return;
    const targets = next === "special" ? model.targets.special : model.targets.basic;
    setSelection({ turnNo: view.turnNo, action: next, target: null });
    // Одна цель — не заставляем игрока делать лишний тап.
    if (targets.length === 1) onMove(next, targets[0]);
  };

  const chooseTarget = (uid: string) => {
    if (busy || !action || !allowed.includes(uid)) return;
    setSelection({ turnNo: view.turnNo, action, target: uid });
    onMove(action, uid);
  };

  return (
    <div className="bt">
      <div className="bt-card">
        <div className="bt-arena-head">
          <div>
            <div className="bt-kicker">{model.modeLabel}</div>
            <h2 style={{ margin: "2px 0 0", fontSize: 19 }}>
              Раунд {model.round} · ход {model.turnNo}
            </h2>
          </div>
          <div className="bt-row">
            <span className={`bt-effect ${model.myTurn ? "buff" : ""}`}>{model.myTurn ? "Твой ход" : "Ход соперника"}</span>
            <button type="button" className="bt-btn ghost" onClick={onRefresh} disabled={busy}>
              Обновить
            </button>
            <button type="button" className="bt-btn danger" onClick={onResign} disabled={busy}>
              Сдаться
            </button>
          </div>
        </div>
      </div>

      <div className="bt-card">
        <div className="bt-team-label">
          <span>Соперник · {view.mode === "pve" ? "ИИ" : (view.players.b?.displayName ?? "Игрок")}</span>
          <span>{model.foe.filter((fighter) => fighter.alive).length} в строю</span>
        </div>
        <div className="bt-fighters">
          {model.foe.map((fighter) => (
            <FighterCard
              key={fighter.uid}
              fighter={fighter}
              targetable={Boolean(action) && model.myTurn && allowed.includes(fighter.uid) && !busy}
              chosen={chosenTarget === fighter.uid}
              onSelect={chooseTarget}
            />
          ))}
        </div>

        <div className="bt-team-label" style={{ marginTop: 14 }}>
          <span>Твоя команда</span>
          <span>{model.mine.filter((fighter) => fighter.alive).length} в строю</span>
        </div>
        <div className="bt-fighters">
          {model.mine.map((fighter) => (
            <FighterCard key={fighter.uid} fighter={fighter} />
          ))}
        </div>
      </div>

      <div className="bt-card bt-actions-bar">
        {error && (
          <div className="bt-error" role="alert">
            <span>{error}</span>
            <small>Состояние боя не изменилось.</small>
          </div>
        )}
        {!error && hint && <p className="bt-muted" style={{ margin: 0, fontSize: 12 }}>{hint}</p>}

        <div className="bt-actions">
          <div className="bt-row">
            <button
              type="button"
              className={`bt-btn ${action === "basic" ? "primary" : ""}`}
              disabled={busy || !model.actions.basic.enabled}
              onClick={() => chooseAction("basic")}
              title={model.actions.basic.reason ?? undefined}
            >
              Базовая атака
            </button>
            <button
              type="button"
              className={`bt-btn ${action === "special" ? "primary" : ""}`}
              disabled={busy || !model.actions.special.enabled}
              onClick={() => chooseAction("special")}
              title={model.actions.special.reason ?? undefined}
            >
              Способность
            </button>
            {action && (
              <button type="button" className="bt-btn ghost" disabled={busy} onClick={() => onMove(action)}>
                Без цели
              </button>
            )}
          </div>

          {!model.myTurn || !model.actions.basic.enabled ? (
            <p className="bt-muted" style={{ margin: 0, fontSize: 12 }}>
              {busy
                ? "Отправляем ход…"
                : model.actions.basic.reason ?? (model.myTurn ? "Выбери действие." : "Ждём хода соперника — экран обновится сам.")}
            </p>
          ) : action ? (
            <div>
              <div className="bt-kicker" style={{ marginBottom: 6 }}>
                Выбери цель
              </div>
              <div className="bt-targets">
                {allowed.map((uid) => (
                  <button
                    key={uid}
                    type="button"
                    className={`bt-target ${chosenTarget === uid ? "on" : ""}`}
                    disabled={busy}
                    onClick={() => chooseTarget(uid)}
                  >
                    {names[uid] ?? uid}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <p className="bt-muted" style={{ margin: 0, fontSize: 12 }}>
              {model.actions.special.enabled
                ? "Выбери действие: базовая атака или способность."
                : `Способность недоступна: ${model.actions.special.reason ?? "перезарядка"}.`}
            </p>
          )}
        </div>
      </div>

      <BattleLog entries={model.log} names={names} />
    </div>
  );
}
