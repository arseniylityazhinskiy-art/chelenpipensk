import { privateInvitesEnabled } from "@/lib/battle-client/invite";
import type { ReactNode } from "react";
import { cards, rarities } from "@/lib/characters";
import s from "./game-sections.module.css";

export function RarityGuide() {
  return <section className={s.hall}>
    <span className={s.label}>Система редкости</span>
    <h2>Охота за легендами</h2>
    <ul className={s.odds}>
      {rarities.map(r => <li key={r.id}>
        <i aria-hidden style={{ color:r.color }} />
        <span>{r.name}</span>
        <strong>{r.dropChance}%</strong>
      </li>)}
    </ul>
    <small>Шанс выпадения карточки из набора</small>
  </section>;
}

type Tab = "owned" | "catalog";
export function CollectionHeader({stats, tab, onTab, error}: {
  stats?: {totalCards:number; uniqueCards:number; progress?:number};
  tab:Tab; onTab:(tab:Tab)=>void; error?:string | null;
}) {
  return <div className={s.controls}>
    {stats ? <>
      <div className={s.summary}>
        <span>Всего карт <b>{stats.totalCards}</b></span>
        <span>В наличии видов <b>{stats.uniqueCards}</b></span>
        <span>Открыто <b>{stats.progress ?? stats.uniqueCards}/{cards.length}</b></span>
      </div>
      <progress aria-label="Открытые карточки" max={cards.length} value={stats.progress ?? stats.uniqueCards}/>
    </> : !error && "Данные загружаются с сервера"}
    {error && <p role="status">{error}</p>}
    <div className={s.switcher} role="group" aria-label="Раздел коллекции">
      <button aria-pressed={tab==="owned"} onClick={()=>onTab("owned")}>В наличии</button>
      <button aria-pressed={tab==="catalog"} onClick={()=>onTab("catalog")}>Каталог</button>
    </div>
  </div>;
}

export type Mode = "pve" | "pvpCreate" | "pvpFriend" | "pvpFind";
export function BattleHall({stats,busy,onChoose,children,preview=false}: {
  stats?:{xp:number;xpToday:number;dailyCap:number} | null;
  busy:boolean; onChoose:(mode:Mode)=>void; children?:ReactNode; preview?:boolean;
}) {
  return <div className={s.modes}>
    <span className={s.label}>Арена</span>
    <h2>Выбери бой</h2>
    {stats && <div className={s.summary}>
      <span>Опыт: <b>{stats.xp} XP</b></span>
      <span>Сегодня: <b>{stats.xpToday}/{stats.dailyCap}</b></span>
    </div>}
    <p>{preview ? "Демо без ИИ и сети. Ты управляешь обеими командами. Вызовы не отправляются."
      : "Оба режима идут по одним правилам. Незавершённый бой может быть только один."}</p>
    {children}
    <div className={s.choice}>
      <button type="button" disabled={busy} onClick={()=>onChoose("pve")}>
        <svg aria-hidden viewBox="0 0 32 32"><path d="M5 15Q5 4 16 3q11 1 11 12l-2 10-6 4V18l8-4M5 14l8 4v11l-6-4zM16 3v10"/></svg>
        <b>Против ИИ</b><span aria-hidden>›</span>
      </button>
      <small>{preview ? "Собери тройку для локального боя." : "PvE без ожидания. ИИ отвечает сразу после твоего хода."}</small>
    </div>
    <div className={s.choice}>
      <h3><svg aria-hidden viewBox="0 0 32 32"><path d="M22 21 4 3l1 6 14 14m-1 2 7-7m-4 3 8 8M10 21 28 3l-1 6-14 14m1 2-7-7m4 3-8 8"/></svg>PvP с другом</h3>
      <small>{preview ? "Приглашения работают только в этой тренировке." : privateInvitesEnabled() ? "Создать вызов — открытый поиск. Для закрытого боя выбери приглашение по ссылке." : "Открытый вызов может принять любой игрок через поиск."}</small>
      {(preview || privateInvitesEnabled()) && <button type="button" disabled={busy} onClick={()=>onChoose("pvpFriend")}>
        <b>Вызвать друга</b><span>10 мин</span>
      </button>}
      <div className={s.actions}>
        <button type="button" disabled={busy} onClick={()=>onChoose("pvpCreate")}>Создать вызов</button>
        <button type="button" disabled={busy} onClick={()=>onChoose("pvpFind")}>Найти соперника</button>
      </div>
    </div>
  </div>;
}
