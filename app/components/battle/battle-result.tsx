"use client";

import { useEffect, useId, useRef } from "react";
import { resultModel } from "@/lib/battle-client/view-model";
import type { BattleStats, BattleView } from "@/lib/battle-client/types";
import { CardFace } from "../card-face";
import css from "./battle-result.module.css";

type BattleResultProps = {
  view: BattleView;
  stats: BattleStats | null;
  busy: boolean;
  demo?: boolean;
  consumeXpAnimation?: (id: string) => boolean;
  error?: string | null;
  onAgain: () => void;
  onHub: () => void;
  onHome: () => void;
};

const symbols = {
  win: "M4 18h24L26 24H6ZM5 17 2 7l8 6 6-10 6 10 8-6-3 10M14 17l2-3 2 3",
  loss: "M16 2 4 6v9q0 9 12 15 12-6 12-15V6ZM18 4l-6 10 7 2-5 11",
  draw: "M16 3v24M9 28h14M4 9h24M7 9 2 20h10ZM25 9l-5 11h10ZM2 20q5 7 10 0M20 20q5 7 10 0",
  neutral: "M16 2 30 16 16 30 2 16ZM9 16h14",
};

export function BattleResult({ view, stats, busy, onAgain, onHub, onHome, demo, consumeXpAnimation, error }: BattleResultProps) {
  const titleId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const award = useRef<HTMLDivElement>(null);
  const result = resultModel(view);
  const finished = view.status === "finished";
  const reward = !demo && finished ? result.reward : null;
  const amount = reward?.amount;
  const summary = finished ? view.summary : null;
  const timedOut = summary?.endedBy === "timeout";
  const mine = view.you.side;
  const winningSide = view.outcome === "win_a" ? 0 : view.outcome === "win_b" ? 1 : mine;
  const team = winningSide === 0 ? view.teams.a : view.teams.b;
  const showTeam = finished && !!view.outcome && team.length > 0;
  const daily = !demo && finished && stats && (!reward || stats.xp === reward.totalXp) ? stats : null;

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView?.({ block: "nearest" });
  }, [view.id]);

  // Only the transition from a live fight arms this animation. A later
  // reward update may consume it, but reopening the report cannot.
  useEffect(() => {
    if (amount === undefined || !consumeXpAnimation?.(view.id)) return;
    if (amount > 0 && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      award.current?.classList.add(css.arrive);
    }
  }, [consumeXpAnimation, view.id, amount]);

  return (
    <section className={`bt-result ${result.tone} ${css.report}`} data-tone={result.tone} aria-labelledby={titleId}>
      <header>
        <div className={css.emblem} aria-hidden="true">
          <svg viewBox="0 0 32 32"><path d={symbols[result.tone]} /></svg>
        </div>
        <div className={css.kicker}>{demo ? "Демо · за состав А" : result.subtitle}</div>
        <h2 id={titleId} ref={heading} tabIndex={-1}>{result.title}</h2>
        {timedOut && <p>{result.tone === "win" ? "Соперник" : "Ты"} трижды подряд не завершил ход вовремя.</p>}
        {summary?.endedBy === "rounds" && <p>Итог по суммарному HP</p>}
        {!finished && <p>{result.note}</p>}
      </header>

      {showTeam && <div className={css.squad}>
        <strong>{demo ? (winningSide === 0 ? "Состав А" : "Состав Б") :
          winningSide === mine ? "Твой состав" : "Состав соперника"}</strong>
        <div className={css.trio}>
          {team.map(f => <div key={f.uid} data-alive={f.alive}>
            <CardFace id={f.cardId} mode="portrait" />
            <b>{f.name}</b>
            <small>{f.alive ? `${f.hp}/${f.maxHp} HP` : "Выбыл"}</small>
          </div>)}
        </div>
      </div>}

      {summary && <div className="bt-details">
        <div className={css.details}>
          <span>Раундов: {summary.rounds}</span>
          <span>Действий: {summary.actions}</span>
        </div>
        <div className={css.score}>
          {demo ? "А" : "Ты"} <b>{summary.hpLeft[mine]}</b> HP <b>{summary.hpLeft[mine === 0 ? 1 : 0]}</b> {demo ? "Б" : "Соперник"}
        </div>
      </div>}

      {finished && view.packReward !== undefined &&
        <strong data-pack-reward={view.packReward} role="status">
          {demo && "Пример · "}{view.mode.toUpperCase()} · {view.packReward
            ? `+${view.packReward} ${view.packReward === 1 ? "набор" : "набора"}` : "Без наборов за бой"}
        </strong>}
      {demo ? <small>Локальный бой · без наград и сохранения</small> :
        <div className={css.reward} role="status" aria-atomic="true">
          {reward && reward.amount > 0 ? <div className="xp" ref={award}>+{reward.amount} XP</div> :
            <strong>{!finished || timedOut && result.tone === "loss" || amount === 0
              ? "Без опыта" : "Начисление опыта не подтверждено"}</strong>}
          {reward && <small>Всего опыта: {reward.totalXp}</small>}
          {view.reward?.levelUp && <strong>Новый уровень {view.reward.levelUp.level} · +{view.reward.levelUp.packs}
            {view.reward.levelUp.packs === 1 ? " набор" : " набора"} за уровень</strong>}
          {daily && <small>Опыт за сегодня: {daily.xpToday} XP (UTC)</small>}
        </div>}
      {error && <p role="alert">{error}</p>}
      <div className={css.actions}>
        <button type="button" className="bt-btn primary" onClick={onAgain} disabled={busy}>
          {busy ? "Готовим бой…" : demo ? "Новый бой" : "Ещё бой"}
        </button>
        <button type="button" className="bt-btn" onClick={onHub} disabled={busy}>На арену</button>
        <button type="button" className="bt-btn ghost" onClick={onHome} disabled={busy}>В игру</button>
      </div>
    </section>
  );
}
