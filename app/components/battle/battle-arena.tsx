"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { actionLabel, arenaModel, fighterNames } from "@/lib/battle-client/view-model";
import type { BattleActionKind, BattleView } from "@/lib/battle-client/types";
import { cards } from "@/lib/characters";
import { useFeedback } from "./feedback-view";
import { FighterCard } from "./fighter-card";
import type { ComputerFrame } from "./computer-playback";
import { BattleLog } from "./battle-log";

type BattleArenaProps = {
  playback?: ComputerFrame | null;
  onSkip?: () => void;
  stale?: boolean;
  needsSync?: boolean;
  view: BattleView;
  busy: boolean;
  error: string | null;
  hint: string | null;
  onMove: (kind: BattleActionKind, target?: string, allyTarget?: string) => void | Promise<void>;
  onResign: () => void;
  onRefresh: () => void;
};

type Pending = { kind: BattleActionKind; target: string | null };
const initial: Pending = { kind: "attack", target: null };

const symbols = {
  attack: "M8 14 18 4l3-1-1 4L10 17M5 12l7 7M8 16l-5 5M2 19l3 3",
  ability: "M12 2c0 6 4 10 10 10-6 0-10 4-10 10 0-6-4-10-10-10C8 12 12 8 12 2ZM4 3v4M2 5h4M19 17v4M17 19h4",
  defend: "M12 2 3 6v5q0 6 9 11 9-5 9-11V6ZM12 6v12",
  pass: "M4 5l10 7-10 7ZM19 5v14",
  duel: "M3 3l4 1 12 14-2 2L4 7ZM14 20l6-6M18 19l3 3M14 8l4-4 3-1-1 4-4 4M8 14l-5 7 7-5M4 14l6 6",
};

function Sigil({ icon }: { icon: keyof typeof symbols }) {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={symbols[icon]} />
  </svg>;
}

function Countdown({ clock, side }: { clock: NonNullable<BattleView["clock"]>; side: 0 | 1 }) {
  const [seconds, setSeconds] = useState(() => Math.max(0, Math.ceil((clock.deadline - clock.serverNow) / 1000)));
  useEffect(() => {
    const end = performance.now() + clock.deadline - clock.serverNow;
    const tick = () => setSeconds(Math.max(0, Math.ceil((end - performance.now()) / 1000)));
    const timer = window.setInterval(tick, 200);
    return () => window.clearInterval(timer);
  }, [clock.deadline, clock.serverNow]);
  return (
    <div className="bt-clock">
      <strong role="timer">{seconds ? `Осталось ${seconds} с` : "Время вышло · обновляем ход…"}</strong>
      <div>Таймауты подряд · ты {clock.streak[side]}/3 · соперник {clock.streak[side === 0 ? 1 : 0]}/3</div>
      <small>Три таймаута подряд — техническое поражение. Добровольный пропуск сбрасывает счётчик.</small>
    </div>
  );
}

export function BattleArena(props: BattleArenaProps) {
  const { view } = props;
  const model = useMemo(() => arenaModel(view), [view]);
  const arena = useFeedback(view, !!props.stale || !!props.error, !!props.playback);
  return <ArenaTurn arena={arena} key={props.playback ? view.id : model.selectionKey} {...props} model={model} />;
}

function ArenaTurn({ playback, onSkip, arena, view, busy: externalBusy, needsSync, error, hint, onMove, onResign, onRefresh, model }:
  BattleArenaProps & { arena: ReturnType<typeof useFeedback>; model: ReturnType<typeof arenaModel> }) {
  const names = useMemo(() => fighterNames(view), [view]);
  const [active, setSelection] = useState<Pending>(initial);
  const [sending, setSending] = useState(false);
  const locked = useRef(false);
  const busy = externalBusy || sending || !!needsSync;
  const pair = active.kind === "ability" ? model.ability.pairEnemies : null;
  const targets = pair && active.target ? pair
    : active.kind === "ability" ? model.targets.ability : model.targets.attack;
  const targetable = model.myTurn && !busy && (active.kind === "attack" || active.kind === "ability");

  // Local to this selectionKey. A new turn never inherits the old highlights.
  const [submitted, setSubmitted] = useState<string[]>([]);
  const acting = playback?.step.turn.actorUid ?? model.activeUid;
  const chosen = (uid: string) => playback ? playback.step.targets.includes(uid) : sending ? submitted.includes(uid) : active.target === uid;

  const send = async (kind: BattleActionKind, target?: string) => {
    if (locked.current || busy || !model.myTurn || !model.actionsEnabled[kind].enabled) return;
    const paired = kind === "ability" && pair;
    if (paired) {
      if (!target || !targets.includes(target)) return;
      if (!active.target) {
        setSelection({ kind, target });
        return;
      }
    }
    const ally = paired ? active.target : null;
    locked.current = true;
    setSending(true);
    setSubmitted([target ?? model.activeUid, ally].filter((id): id is string => !!id));
    setSelection({kind, target: ally ?? target ?? null});
    try {
      if (ally) await onMove(kind, target, ally);
      else await onMove(kind, target);
    } finally {
      locked.current = false;
      setSending(false);
      setSelection(initial);
    }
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
    <div ref={arena} className="bt bt-arena" data-computer={playback ? "playing" : undefined}>
      <div className="bt-card bt-arena-head">
        <div className="bt-round">
          <div className="bt-kicker">{model.modeLabel}</div>
          <h2>Раунд {model.round}</h2>
        </div>
        <div className="bt-current" aria-live="polite">
          <span>{playback ? `Ход ИИ… ${playback.index + 1}/${playback.count}` : model.myTurn ? "Твой ход" : "Ход соперника"}</span>
          <strong>{acting && names[acting]}</strong>
        </div>
        <strong className="bt-od">{playback?.impact ? "◆" : `ОД ${model.od}`}</strong>
        {view.clock && <Countdown clock={view.clock} side={view.you.side} />}
      </div>

      <div className="bt-card bt-field">
        <div className="bt-team-label">
          <span>Соперник · {view.mode === "pve" ? "ИИ" : ((view.you.side === 0 ? view.players.b : view.players.a)?.displayName ?? "Игрок")}</span>
          <span>{model.foe.filter((fighter) => fighter.alive).length} в строю</span>
        </div>
        <div className="bt-fighters">
          {model.foe.map((fighter) => (
            <FighterCard
              key={fighter.uid}
              fighter={fighter}
              acting={acting === fighter.uid}
              targetable={targetable && targets.includes(fighter.uid)}
              chosen={chosen(fighter.uid)}
              onSelect={(uid) => send(active.kind, uid)}
            />
          ))}
        </div>

        <div className="bt-crossing" role="status" aria-atomic="true">
          {playback ? <strong data-ai-action={playback.step.kind}>
            ИИ · {actionLabel(playback.step.kind)}
            {playback.periodic.length > 0 && <small>Начало хода · {playback.periodic.join(" · ")}</small>}
          </strong> : sending ? <span className="bt-sending">Выполняем ход…</span>
            : pair && active.target ? <strong>✓ Союзник выбран · выбери противника</strong>
            : <Sigil icon="duel" />}
        </div>
        <div className="bt-team-label">
          <span>Твоя команда</span>
          <span>{model.mine.filter((fighter) => fighter.alive).length} в строю</span>
        </div>
        <div className="bt-fighters">
          {model.mine.map((fighter) => (
            <FighterCard
              key={fighter.uid}
              fighter={fighter}
              acting={acting === fighter.uid}
              targetable={targetable && targets.includes(fighter.uid)}
              chosen={chosen(fighter.uid)}
              onSelect={(uid) => send(active.kind, uid)}
            />
          ))}
        </div>
      </div>

      <div className="bt-card bt-actions-bar">
        {error && (
          <div className="bt-error" role="alert">
            <span>{error}</span>
            {needsSync && <button type="button" className="bt-btn" disabled={externalBusy} onClick={onRefresh}>Обновить бой</button>}
          </div>
        )}
        {!error && hint && (
          <p className="bt-muted" style={{ margin: 0, fontSize: 12 }}>
            {hint}
          </p>
        )}

        {playback ? <div className="bt-row">
          <span className="bt-muted">Ход ИИ…</span>
          <button type="button" className="bt-btn" onClick={onSkip}>Пропустить показ</button>
        </div> : <div className="bt-actions">
          <div className="bt-row bt-commands" aria-busy={sending} role="group" aria-label="Действия бойца">
            <button
              type="button"
              className={`bt-btn ${active.kind === "attack" ? "primary" : ""}`}
              data-sending={sending && active.kind === "attack"}
              disabled={busy || !model.actionsEnabled.attack.enabled}
              aria-pressed={active.kind === "attack"}
              onClick={() => choose("attack")}
              title={model.actionsEnabled.attack.reason ?? "Стоимость 1 ОД"}
            >
              <Sigil icon="attack" /><span>Атака · 1 ОД</span>
            </button>
            <button
              type="button"
              className={`bt-btn ${active.kind === "ability" ? "primary" : ""}`}
              data-sending={sending && active.kind === "ability"}
              disabled={busy || !model.actionsEnabled.ability.enabled}
              aria-pressed={active.kind === "ability"}
              onClick={() => choose("ability")}
              title={model.actionsEnabled.ability.reason ?? undefined}
            >
              <Sigil icon="ability" /><span>Способность · {model.ability.cost} ОД</span>
            </button>
            <button
              type="button"
              className="bt-btn"
              data-sending={sending && active.kind === "defend"}
              disabled={busy || !model.actionsEnabled.defend.enabled}
              onClick={() => send("defend")}
              title="Стоимость 1 ОД, −30% от следующего попадания"
            >
              <Sigil icon="defend" /><span>Защита · 1 ОД</span>
            </button>
            <button
              type="button"
              className="bt-btn ghost"
              data-sending={sending && active.kind === "pass"}
              disabled={busy || !model.actionsEnabled.pass.enabled}
              onClick={() => send("pass")}
              title="Пропуск бесплатный и завершает ход"
            >
              <Sigil icon="pass" /><span>Пропустить</span>
            </button>
          </div>

          {model.myTurn && !model.actionsEnabled.ability.enabled && model.actionsEnabled.ability.reason && (
            <small className="bt-reason">Способность недоступна: {model.actionsEnabled.ability.reason}</small>
          )}
          {sending ? <strong className="bt-sending" aria-hidden="true">{actionLabel(active.kind)} · ждём ответ…</strong>
          : needsSync ? null : !model.myTurn ? (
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
        </div>}
        {!playback && model.myTurn && ability && (
          <p className="bt-muted bt-description">
            {ability.category} · КД {ability.cooldown} собственных хода. {ability.text}
          </p>
        )}
      </div>

      <div className="bt-row bt-utilities">
        <button type="button" className="bt-btn ghost" onClick={onRefresh} disabled={externalBusy || sending}>
          Обновить
        </button>
        <button type="button" className="bt-btn danger" onClick={onResign} disabled={busy}>
          Сдаться
        </button>
      </div>
      <BattleLog entries={model.log} names={names} />
    </div>
  );
}
