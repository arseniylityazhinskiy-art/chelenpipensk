"use client";

import { useMemo, useState } from "react";
import { actionLabel, arenaModel, fighterNames } from "@/lib/battle-client/view-model";
import type { BattleActionKind, BattleView } from "@/lib/battle-client/types";
import { FighterCard } from "./fighter-card";
import { BattleLog } from "./battle-log";

type BattleArenaProps = {
  view: BattleView;
  busy: boolean;
  error: string | null;
  hint: string | null;
  onMove: (kind: BattleActionKind, target?: string) => void;
  onResign: () => void;
  onRefresh: () => void;
};

type Pending = { turnNo: number; kind: BattleActionKind; target: string | null };

/**
 * Арена v1.1: шесть бойцов, очередь, ОД, доступные действия и допустимые цели.
 *
 * Клиент ничего не считает: ОД, КД, готовность способности и список целей
 * приходят в `view.turn`, ход уходит как намерение (`kind` + `target`).
 * Несколько действий за ход — это несколько запросов с одним и тем же `turnNo`,
 * пока сервер не передаст очередь.
 */
export function BattleArena({ view, busy, error, hint, onMove, onResign, onRefresh }: BattleArenaProps) {
  const model = useMemo(() => arenaModel(view), [view]);
  const names = useMemo(() => fighterNames(view), [view]);
  const [selection, setSelection] = useState<Pending>({ turnNo: view.turnNo, kind: "attack", target: null });

  const active: Pending = selection.turnNo === view.turnNo ? selection : { turnNo: view.turnNo, kind: "attack", target: null };
  const targets = active.kind === "ability" ? model.targets.ability : model.targets.attack;
  const targetable = model.myTurn && !busy && (active.kind === "attack" || active.kind === "ability");

  const send = (kind: BattleActionKind, target?: string) => {
    if (busy || !model.myTurn) return;
    setSelection({ turnNo: view.turnNo, kind, target: target ?? null });
    onMove(kind, target);
  };

  const choose = (kind: BattleActionKind) => {
    if (busy || !model.myTurn) return;
    setSelection({ turnNo: view.turnNo, kind, target: null });
    const list = kind === "ability" ? model.targets.ability : model.targets.attack;
    // Если цель одна, лишний тап не нужен; способность без цели отправляем сразу.
    if (kind === "ability" && !model.ability.requiresTarget) {
      send("ability");
      return;
    }
    if (list.length === 1) send(kind, list[0]);
  };

  const abilityLabel = model.ability.label
    ? `${model.ability.label} · ${model.ability.cost} ОД`
    : "Способность";

  return (
    <div className="bt">
      <div className="bt-card">
        <div className="bt-arena-head">
          <div>
            <div className="bt-kicker">{model.modeLabel}</div>
            <h2 style={{ margin: "2px 0 0", fontSize: 19 }}>
              Раунд {model.round} · {model.myTurn ? `твой ход · ОД ${model.od}` : "ход соперника"}
            </h2>
          </div>
          <div className="bt-row">
            <span className={`bt-effect ${model.myTurn ? "buff" : ""}`}>
              {model.myTurn ? "Твой ход" : "Ход соперника"}
            </span>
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
              acting={model.activeUid === fighter.uid}
              targetable={targetable && targets.includes(fighter.uid)}
              chosen={active.target === fighter.uid}
              onSelect={(uid) => send(active.kind, uid)}
            />
          ))}
        </div>

        <div className="bt-team-label" style={{ marginTop: 14 }}>
          <span>Твоя команда</span>
          <span>{model.mine.filter((fighter) => fighter.alive).length} в строю</span>
        </div>
        <div className="bt-fighters">
          {model.mine.map((fighter) => (
            <FighterCard
              key={fighter.uid}
              fighter={fighter}
              acting={model.activeUid === fighter.uid}
              targetable={targetable && targets.includes(fighter.uid)}
              chosen={active.target === fighter.uid}
              onSelect={(uid) => send(active.kind, uid)}
            />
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
        {!error && hint && (
          <p className="bt-muted" style={{ margin: 0, fontSize: 12 }}>
            {hint}
          </p>
        )}

        <div className="bt-actions">
          <div className="bt-row">
            <button
              type="button"
              className={`bt-btn ${active.kind === "attack" ? "primary" : ""}`}
              disabled={busy || !model.actionsEnabled.attack.enabled}
              onClick={() => choose("attack")}
              title={model.actionsEnabled.attack.reason ?? "Стоимость 1 ОД"}
            >
              Атака · 1 ОД
            </button>
            <button
              type="button"
              className={`bt-btn ${active.kind === "ability" ? "primary" : ""}`}
              disabled={busy || !model.actionsEnabled.ability.enabled}
              onClick={() => choose("ability")}
              title={model.actionsEnabled.ability.reason ?? undefined}
            >
              {abilityLabel}
            </button>
            <button
              type="button"
              className="bt-btn"
              disabled={busy || !model.actionsEnabled.defend.enabled}
              onClick={() => send("defend")}
              title="Стоимость 1 ОД, −30% от следующего попадания"
            >
              Защита · 1 ОД
            </button>
            <button
              type="button"
              className="bt-btn ghost"
              disabled={busy || !model.actionsEnabled.pass.enabled}
              onClick={() => send("pass")}
              title="Пропуск бесплатный и завершает ход"
            >
              Пропустить
            </button>
          </div>

          {!model.myTurn ? (
            <p className="bt-muted" style={{ margin: 0, fontSize: 12 }}>
              Ждём хода соперника — экран обновится сам.
            </p>
          ) : active.kind === "defend" || active.kind === "pass" ? null : targets.length > 0 ? (
            <div>
              <div className="bt-kicker" style={{ marginBottom: 6 }}>
                {actionLabel(active.kind)}: выбери цель
              </div>
              <div className="bt-targets">
                {targets.map((uid) => (
                  <button
                    key={uid}
                    type="button"
                    className={`bt-target ${active.target === uid ? "on" : ""}`}
                    disabled={busy}
                    onClick={() => send(active.kind, uid)}
                  >
                    {names[uid] ?? uid}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <p className="bt-muted" style={{ margin: 0, fontSize: 12 }}>
              {active.kind === "ability"
                ? `Способность недоступна: ${model.actionsEnabled.ability.reason ?? "нет допустимых целей"}.`
                : "Нет доступных целей."}
            </p>
          )}
        </div>
      </div>

      <BattleLog entries={model.log} names={names} />
    </div>
  );
}
