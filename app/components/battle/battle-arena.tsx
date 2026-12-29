"use client";

import { useEffect, useMemo, useState } from "react";
import { actionLabel, arenaModel, fighterNames } from "@/lib/battle-client/view-model";
import type { BattleActionKind, BattleView } from "@/lib/battle-client/types";
import { cards } from "@/lib/characters";
import { FighterCard } from "./fighter-card";
import { BattleLog } from "./battle-log";

type BattleArenaProps = {
  view: BattleView;
  busy: boolean;
  error: string | null;
  hint: string | null;
  onMove: (kind: BattleActionKind, target?: string, allyTarget?: string) => void;
  onResign: () => void;
  onRefresh: () => void;
};

type Pending = { kind: BattleActionKind; target: string | null };
const initial: Pending = { kind: "attack", target: null };

function Countdown({ clock, side }: { clock: NonNullable<BattleView["clock"]>; side: 0 | 1 }) {
  const [seconds, setSeconds] = useState(() => Math.max(0, Math.ceil((clock.deadline - clock.serverNow) / 1000)));
  useEffect(() => {
    const end = performance.now() + clock.deadline - clock.serverNow;
    const tick = () => setSeconds(Math.max(0, Math.ceil((end - performance.now()) / 1000)));
    const timer = window.setInterval(tick, 200);
    return () => window.clearInterval(timer);
  }, [clock.deadline, clock.serverNow]);
  return (
    <div>
      <strong role="timer">{seconds ? `Осталось ${seconds} с` : "Время вышло · обновляем ход…"}</strong>
      <div>Таймауты подряд · ты {clock.streak[side]}/3 · соперник {clock.streak[side === 0 ? 1 : 0]}/3</div>
      <small>Три таймаута подряд — техническое поражение. Добровольный пропуск сбрасывает счётчик.</small>
    </div>
  );
}

export function BattleArena(props: BattleArenaProps) {
  const { view } = props;
  const model = useMemo(() => arenaModel(view), [view]);
  return <ArenaTurn key={model.selectionKey} {...props} model={model} />;
}

function ArenaTurn({ view, busy, error, hint, onMove, onResign, onRefresh, model }:
  BattleArenaProps & { model: ReturnType<typeof arenaModel> }) {
  const names = useMemo(() => fighterNames(view), [view]);
  const [active, setSelection] = useState<Pending>(initial);
  const pair = active.kind === "ability" ? model.ability.pairEnemies : null;
  const targets = pair && active.target ? pair
    : active.kind === "ability" ? model.targets.ability : model.targets.attack;
  const targetable = model.myTurn && !busy && (active.kind === "attack" || active.kind === "ability");

  const send = (kind: BattleActionKind, target?: string) => {
    if (busy || !model.myTurn) return;
    if (kind === "ability" && pair) {
      if (!model.ability.enabled || !target || !targets.includes(target)) return;
      if (!active.target) {
        setSelection({ kind, target });
        return;
      }
      setSelection(initial);
      onMove(kind, target, active.target);
      return;
    }
    setSelection({ kind, target: target ?? null });
    onMove(kind, target);
  };

  const choose = (kind: BattleActionKind) => {
    if (busy || !model.myTurn) return;
    setSelection({ kind, target: null });
    if (kind === "ability" && model.ability.pairEnemies) return;
    const list = kind === "ability" ? model.targets.ability : model.targets.attack;
    if (kind === "ability" && !model.ability.requiresTarget) {
      send("ability");
      return;
    }
    if (list.length === 1) send(kind, list[0]);
  };

  const actor = model.mine.find(fighter => fighter.uid === model.activeUid);
  const ability = cards.find(card => card.id === actor?.cardId)?.ability;

  return (
    <div className="bt">
      <div className="bt-card">
        <div className="bt-arena-head">
          <div>
            <div className="bt-kicker">{model.modeLabel}</div>
            <h2 style={{ margin: "2px 0 0", fontSize: 19 }}>
              Раунд {model.round} · {model.myTurn ? `твой ход · ОД ${model.od}` : "ход соперника"}
            </h2>
            {view.clock && <Countdown clock={view.clock} side={view.you.side} />}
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

        {model.myTurn && ability && (
          <p className="bt-muted">
            {ability.category} · КД {ability.cooldown} собственных хода. {ability.text}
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
              Способность · {model.ability.cost} ОД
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
                {pair
                  ? active.target
                    ? `2/2 · Выбери противника (SPD −2). Союзник: ${names[active.target] ?? active.target}`
                    : "1/2 · Выбери союзника (SPD +2), можно себя"
                  : `${actionLabel(active.kind)}: выбери цель`}
              </div>
              <div className="bt-targets">
                {pair && (
                  <button type="button" className="bt-target" disabled={busy} onClick={() => setSelection(initial)}>
                    Отменить выбор
                  </button>
                )}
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
