"use client";

import { useState, type ReactNode } from "react";
import { historyRows } from "@/lib/battle-client/view-model";
import type { BattleHistoryEntry, BattleStats } from "@/lib/battle-client/types";
import s from "./social.module.css";

type Person = { displayName:string; avatarUrl?:string|null; username?:string|null; telegramId?:string };
type Action = { onOpenBattle:()=>void };

function Portrait({ person }: {person:Person}) {
  const [failed,setFailed] = useState(false);
  const initials = person.displayName.trim().split(/\s+/).slice(0,2).map(word=>Array.from(word)[0]).join("");
  return <span className={s.seal} aria-hidden="true">
    {person.avatarUrl?.startsWith("https://") && !failed ?
      // Remote Telegram URLs are optional and never sent to the image optimizer.
      // eslint-disable-next-line @next/next/no-img-element
      <img alt="" referrerPolicy="no-referrer" src={person.avatarUrl} onError={()=>setFailed(true)}/> :
      initials.toUpperCase() || "✦"}
  </span>;
}

function PersonRow({person}:{person:Person}) {
  return <div className={s.person}>
    <Portrait key={person.avatarUrl} person={person}/>
    <div><strong>{person.displayName}</strong>
      {person.username && <small>@{person.username}</small>}
      {person.telegramId && <small>Telegram ID: {person.telegramId}</small>}
    </div>
  </div>;
}

export function Profile({person,children,onLogout}:{person?:Person|null;children:ReactNode;onLogout?:()=>void}) {
  return <section className={s.shell}>
    <div className={s.panel}>
      <h3>Профиль игрока</h3>
      {person && <PersonRow person={person}/>}
      {onLogout && <button className={s.exit} onClick={onLogout}>Выйти</button>}
    </div>
    {children}
  </section>;
}

export function Friends({demo=false,onOpenBattle}:Action & {demo?:boolean}) {
  return <section className={s.shell}>
    <div className={s.panel}>
      <svg className={s.mark} aria-hidden="true" viewBox="0 0 52 46" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M26 2 46 9v11q0 14-20 24Q6 34 6 20V9Z"/>
        <circle cx="21" cy="17" r="4"/><circle cx="32" cy="17" r="4"/>
        <path d="M14 30q6-14 14 0m-4 0q8-14 15 0"/>
      </svg>
      <h3>Друзья</h3>
      {demo ? <>
        <p>Демо · Вымышленные имена. В тренировке вы управляете обеими командами.</p>
        {["Северный Страж","Искательница забытых созвездий"].map(displayName=>
          <PersonRow key={displayName} person={{displayName}}/>)}
      </> : <p>Список друзей пока в разработке. Чтобы сыграть с другом, выбери «Создать вызов» на арене и отправь ему ссылку из боя.</p>}
      <button className={s.gold} onClick={onOpenBattle}>{demo?"К тренировке":"На арену"}</button>
    </div>
  </section>;
}

type RecordProps = Action & {
  stats:BattleStats|null; history:BattleHistoryEntry[]|null;
  error?:string|null; onRetry?:()=>void;
};

export function RecordView({stats,history,error,onRetry,onOpenBattle}:RecordProps) {
  const [expanded,setExpanded] = useState(false);
  const rows = historyRows(history ?? []);
  const b = stats?.battles;
  return <>
    {error && <div role="alert" className={s.panel}>{error}
      {onRetry && <button onClick={onRetry}>Повторить</button>}
    </div>}
    {!error && (!stats || !history) && <p role="status">Загружаем боевую статистику…</p>}
    {stats && b && <div className={s.panel}>
      <h3>Боевой профиль</h3>
      <div className={s.xp}>{stats.xp} XP</div>
      {stats.dailyCap>0 && <progress aria-label="Опыт за сегодня" value={stats.xpToday} max={stats.dailyCap}/>}
      <small>Сегодня: {stats.xpToday} / {stats.dailyCap} XP (UTC) · до лимита {Math.max(0,stats.dailyCap-stats.xpToday)}</small>
      <div className={s.stats}>
        {[[b.total,"боёв"],[b.wins,"побед"],[b.losses,"поражений"],[b.draws,"ничьих"]].map(([value,label])=>
          <div key={label} className="bt-stat"><b>{value}</b><small>{label}</small></div>)}
      </div>
      <small>PvE: {b.pve} · PvP: {b.pvp}{b.unfinished>0 && " · есть незавершённый бой"}</small>
      <button className={s.gold} onClick={onOpenBattle}>На арену</button>
    </div>}
    {history && <div className={s.panel}>
      <h3>Последние матчи</h3>
      {!rows.length && <p>Пока нет матчей — самое время начать первый бой.</p>}
      <div className="bt-history">
        {rows.slice(0,expanded ? rows.length : 10).map((row,i)=>{
          const entry = history[i];
          const finished = entry.status==="finished";
          return <div key={row.id} className={s.row+" bt-history-row"} data-tone={row.tone}>
            <strong>{finished ? row.title : row.statusLabel}</strong>
            <time dateTime={entry.finishedAt ?? entry.createdAt}>{row.dateLabel}</time>
            <small>{row.modeLabel}{entry.opponent && <> · <bdi>{entry.opponent}</bdi></>}</small>
            {finished && entry.summary && <details>
              <summary>Сводка боя</summary>
              {entry.packReward !== undefined && <small>Наборов получено: {entry.packReward}</small>}
              <small>Раундов: {entry.summary.rounds} · Действий: {entry.summary.actions}</small>
            </details>}
          </div>;
        })}
      </div>
      {rows.length>10 && <button aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>
        {expanded?"Свернуть":"Показать ещё ("+(rows.length-10)+")"}
      </button>}
    </div>}
  </>;
}
