"use client";

import Image from "next/image";
import { cards, initialCharacters } from "@/lib/characters";
import { CardFace } from "./card-face";
import css from "./game-menu.module.css";

const labels = {
  home: "Главная", collection: "Коллекция", battle: "Битва", packs: "Открыть набор",
  team: "Моя колода", friends: "Друзья", profile: "Профиль",
};
export type Screen = keyof typeof labels;
type MenuProps = { onOpen: (screen: Screen) => void };

const paths: Record<Screen, string> = {
  home: "M2 11 12 3l10 8M5 9v12h5v-7h4v7h5V9",
  collection: "M8 3h12v16H8zM5 6H3v16h12v-1M14 7l3 4-3 4-3-4z",
  battle: "M3 3l4 1 12 14-2 2L4 7ZM14 20l6-6M18 19l3 3M14 8l4-4 3-1-1 4-4 4M8 14l-5 7 7-5M4 14l6 6",
  packs: "M4 2h16v20H4zM4 5h16M4 19h16M12 7c0 3 2 5 5 5-3 0-5 2-5 5 0-3-2-5-5-5 3 0 5-2 5-5Z",
  team: "M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5",
  friends: "M2 20v-2a6 6 0 0 1 12 0v2M12 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M16 3a4 4 0 0 1 0 8m1 2q5 1 5 7",
  profile: "M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21v-1a8 7 0 0 1 16 0v1",
};

function Icon({ id }: { id: Screen }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none"
    stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
    <path d={paths[id]} />
  </svg>;
}

export function GameHeader({ accountLabel, onOpen }: MenuProps & { accountLabel: string }) {
  return <header className={css.mast}>
    <div className={css.brand}>
      <Image className={css.seal} src="/card-lab-assets/game-logo.webp" alt="" width={44} height={44} unoptimized />
      <div><strong>ЧЛЕНПИПЕНСК</strong><small>Жетоны · не заведены</small></div>
    </div>
    <button className={`account-button ${css.account}`} type="button" onClick={() => onOpen("profile")}>
      <Icon id="profile" /><span>{accountLabel}</span>
    </button>
  </header>;
}

const tabs = ["home", "collection", "battle", "friends"] as const;

export function GameNavigation({ screen, onOpen }: MenuProps & { screen: Screen }) {
  return <nav className={css.dock} aria-label="Основная навигация">
    <div>
      {tabs.map(id => <button key={id} type="button" className={`nav${screen === id ? " active" : ""}`}
        aria-current={screen === id ? "page" : undefined} onClick={() => onOpen(id)}>
        <Icon id={id} />{id === "collection" ? "Карты" : labels[id]}
      </button>)}
    </div>
  </nav>;
}

const shortcuts = ["collection", "team", "friends", "profile"] as const;

export function GameHome({ onOpen, preview = false, packCount }: MenuProps & { preview?: boolean; packCount?: number }) {
  const count = packCount && packCount > 0 ? packCount : null;
  return <div className={css.home}>
    <section className={css.hero}>
      <div className={css.fan} aria-hidden="true">
        {["C008", "C034", "C005"].map(id =>
          <div key={id}><CardFace id={id} /></div>)}
      </div>
      <div className={css.intro}>
        <h1>Собери своих. <span>Победи всех.</span></h1>
        <p>Выбери трёх бойцов и выходи на арену.</p>
        <div className={css.actions}>
          <button className="tile" type="button" onClick={() => onOpen("battle")}>
            <Icon id="battle" />{preview ? "Состав и бой" : "В бой"}
          </button>
          <button className={`tile ${css.packs}`} type="button" onClick={() => onOpen("packs")}
            aria-label={count ? labels.packs + ". Неоткрытых наборов: " + count : undefined}>
            <Icon id="packs" />{labels.packs}
            {count && <span className={css.badge} aria-hidden="true">{count}</span>}
          </button>
        </div>
      </div>
    </section>
    <section className={css.shortcuts} aria-label="Игровое меню">
      {shortcuts.map(id => <button className="tile" type="button" key={id} onClick={() => onOpen(id)}>
        <Icon id={id} /><span>{labels[id]}</span><span aria-hidden="true">›</span>
      </button>)}
    </section>
    <section className={css.roster}>
      <div className={css.heading}>
        <div><small>Стартовый состав</small><h2>Персонажи · {initialCharacters.length}</h2></div>
        <button type="button" onClick={() => onOpen("collection")}>К карточкам <span aria-hidden="true">→</span></button>
      </div>
      <ul>
        {initialCharacters.map(name => <li key={name}>
          <span aria-hidden="true">{name.split(" ").slice(0,2).map(word => word[0]).join("")}</span>
          {name}
        </li>)}
      </ul>
      <p>В каталоге {cards.length} карт</p>
    </section>
  </div>;
}
