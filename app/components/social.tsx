"use client";

import { levelInfo } from "@/lib/game/levels";
import type { Rival, RivalPage } from "@/lib/battle/opponents";
import { useEffect, useState, type ReactNode } from "react";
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

const demoRivals: Rival[] = ["Северный Страж","Искательница забытых созвездий"].map((name,i)=>({
  name, level: i ? 10 : 5, match:String(i), total:3, wins:1, losses:1, draws:1, last:`2026-12-0${9-i}T12:00:00Z`,
}));

function sample(rival: Rival|null): RivalPage {
  if (!rival) return { rivals:demoRivals, more:false };
  const outcomes = ["win","loss","draw"] as const;
  return { more:false, meetings:outcomes.map((result,i)=>({
    result, id:String(i), date:new Date(Date.parse(rival.last)-86400000*i).toISOString(),
    technical:i===1, rounds:3+i, actions:17+i,
  })) };
}

function RivalList({demo,rival,page,onSelect,onPage}:{
  demo:boolean; rival:Rival|null; page:number; onSelect:(r:Rival)=>void; onPage:(n:number)=>void;
}) {
  const [data,setData] = useState<RivalPage|null>(()=>demo ? sample(rival) : null);
  const [failed,setFailed] = useState(false);
  const [attempt,retry] = useState(0);
  useEffect(()=>{
    if (demo) return;
    const controller = new AbortController();
    const params = new URLSearchParams({page:String(page)});
    if (rival) params.set("match",rival.match);
    fetch("/api/battle/opponents?"+params,{signal:controller.signal,cache:"no-store"})
      .then(response=>{
        if (!response.ok) throw new Error();
        return response.json();
      })
      .then(value=>{if (!controller.signal.aborted) setData(value);})
      .catch(()=>{if (!controller.signal.aborted) setFailed(true);});
    return ()=>controller.abort();
  },[demo,rival,page,attempt]);
  if (failed) return <div role="alert">Не удалось загрузить встречи.
    <button onClick={()=>{setFailed(false); retry(attempt+1);}}>Повторить</button></div>;
  if (!data) return <p role="status">Загружаем встречи…</p>;
  return <>
    {"rivals" in data ? data.rivals.length ? data.rivals.map(r=>
      <button key={r.match} className={s.rival} onClick={()=>onSelect(r)}>
        <Portrait person={{displayName:r.name}}/>
        <span><bdi>{r.name}</bdi>
          <small>Уровень {r.level} · Встречи · {r.total} · {new Date(r.last).toLocaleDateString("ru-RU")}</small>
          <small>Победы {r.wins} · Поражения {r.losses} · Ничьи {r.draws}</small>
        </span><span aria-hidden="true">›</span>
      </button>) : <p>Здесь появятся соперники после завершённых боёв PvP.</p>
    : data.meetings.length ? data.meetings.map(m=>
      <div key={m.id} className={s.row} data-tone={m.result}>
        <strong>{m.result==="draw" ? "Ничья" : m.result==="win" ?
          (m.technical?"Техническая победа":"Победа") :
          (m.technical?"Техническое поражение":"Поражение")}</strong>
        <time dateTime={m.date}>{new Date(m.date).toLocaleString("ru-RU",{dateStyle:"short",timeStyle:"short"})}</time>
        {m.rounds!=null && m.actions!=null && <details>
          <summary>Сводка боя</summary>Раундов: {m.rounds} · Действий: {m.actions}
        </details>}
      </div>) : <p>Нет завершённых встреч.</p>}
    {(page>0 || data.more) && <div role="group" aria-label="Страницы">
      {page>0 && <button onClick={()=>onPage(page-1)}>Назад</button>}
      {data.more && <button onClick={()=>onPage(page+1)}>Далее</button>}
    </div>}
  </>;
}

export function Friends({demo=false,onOpenBattle}:Action & {demo?:boolean}) {
  const [rival,select] = useState<Rival|null>(null);
  const [listPage,setListPage] = useState(0);
  const [historyPage,setHistoryPage] = useState(0);
  const page = rival ? historyPage : listPage;
  return <section className={s.shell}>
    <div className={s.panel}>
      <h3 aria-live="polite">{rival ? <bdi>{rival.name}</bdi> : "Друзья · соперники"}</h3>
      {demo && <p>Демо · Вымышленные имена и результаты</p>}
      {rival ? <button onClick={()=>select(null)}>← Все соперники</button> :
        <p>Твои встречи в PvP · последние сверху</p>}
      <RivalList key={(rival?.match ?? "all")+":"+page} demo={demo} rival={rival} page={page}
        onPage={rival ? setHistoryPage : setListPage} onSelect={r=>{setHistoryPage(0);select(r);}}/>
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
  const rank = stats && levelInfo(stats.xp);
  return <>
    {error && <div role="alert" className={s.panel}>{error}
      {onRetry && <button onClick={onRetry}>Повторить</button>}
    </div>}
    {!error && (!stats || !history) && <p role="status">Загружаем боевую статистику…</p>}
    {stats && b && rank && <div className={s.panel}>
      <h3>Боевой профиль</h3>
      <div className={s.rank}>
        <b aria-hidden="true">{rank.level}</b>
        <div><strong>Уровень {rank.level}</strong>
          <small>{rank.title}{rank.milestone > 0 && <span aria-label="Знак отличия"> ✦ {rank.milestone}</span>}</small>
        </div>
      </div>
      <div className={s.xp}>{stats.xp} XP</div>
      <progress aria-label={`До уровня ${rank.level + 1}`} value={stats.xp-rank.start} max={rank.next-rank.start}/>
      <small>До уровня {rank.level + 1} ещё {rank.next-stats.xp} XP · порог {rank.next} XP</small>
      <p>Следующий уровень · {rank.reward===3 ? "3 набора и знак отличия" : "1 набор"}</p>
      {stats.levelPacks !== undefined && <small>Всего получено наборов за уровни · {stats.levelPacks}</small>}
      <small>Сегодня +{stats.xpToday} XP (UTC) · Опыт копится и не меняет силу карт.</small>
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
