"use client";

import Image from "next/image";
import { useState } from "react";
import { cards, originalCards } from "@/lib/characters";
import { formatAbility } from "@/lib/ability-copy";
import styles from "./card-face.module.css";

const catalog = new Map(cards.map(card => [card.id, card]));
const icons = {
  HP: "M12 21 3 12C-4 3 8 0 12 6c4-6 16-3 9 6Z",
  ATK: "M21 2 15 4 7 14 4 11 2 13 6 17 2 21 4 23 8 19 12 23 14 21 11 18 21 8Z",
  SPD: "M14 1 3 14h8l-2 9 12-14h-8Z",
};
const statNames = { HP: "Здоровье", ATK: "Атака", SPD: "Скорость" };

export function CardStat({ stat, value, max }: { stat: keyof typeof icons; value: number; max?: number }) {
  const label = statNames[stat];
  const text = max === undefined ? String(value) : `${value}/${max}`;
  return <span className={styles.statValue} data-stat={stat} role="img"
    title={`${label} · ${stat} ${text}`}
    aria-label={`${label}: ${value}${max === undefined ? "" : " из " + max}`}>
    <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24"><path d={icons[stat]} /></svg>
    <b>{text}</b>
  </span>;
}

// Keyed by URL so a failed download never hides the next selected card.
function Layer({file, frame = false}: {file: string; frame?: boolean}) {
  const [status, setStatus] = useState("loading");
  if (status === "failed") return null;
  return <Image unoptimized alt="" src={`/card-lab-assets/${file}.webp`}
    width={frame ? 960 : 1320} height={frame ? 1440 : 660}
    className={frame ? styles.frame : undefined} data-ready={status === "ready"}
    onLoad={() => setStatus("ready")} onError={() => setStatus("failed")} />;
}

type Props = { rules?: 1 | 2; id: string; mode?: "detail" | "mini" | "portrait" };

export function CardFace({id, rules, mode = "mini"}: Props) {
  const card = rules === 1 ? originalCards.find(c=>c.id===id) : catalog.get(id);
  if (!card) return <span>{id}</span>;
  const {name, characterName, rarity, stats, ability} = card;
  const values = {HP: stats.hp, ATK: stats.attack, SPD: stats.speed};
  const portrait = mode === "portrait";
  const face = <span className={`${styles.card} ${mode === "mini" ? styles.grid : ""}`}
    data-card={id} data-mode={mode} data-rarity={rarity} aria-hidden={portrait}>
    <span className={`art ${styles.art}`} aria-hidden="true">
      {characterName.split(" ").slice(0,2).map(word => word[0]).join("")}
      <Layer key={id} file={id + "-art"} />
    </span>
    <Layer key={rarity} file={rarity + "-frame"} frame />
    {!portrait && <>
      <span className={styles.cardId}>{id}</span>
      {mode === "detail" ? <>
        <span className={styles.heading} data-wide={characterName.length > 21}>{characterName}</span>
        <span className={styles.rarity}>{card.rarityName}</span>
        <span className={styles.title} data-long={name.length > 19} data-wrap={name.length > 26}>{name}</span>
        <span className={styles.cost} data-wide={rarity === "legendary" && ability.category.length > 10}>
          {ability.category}　{ability.cost} ОД　КД {ability.cooldown}
        </span>
        <span className={styles.effects} data-dense={ability.steps.length > 2}>
          {formatAbility(ability).short.map((line,i) => <span key={i}>{line}</span>)}
        </span>
      </> : <span className={styles.caption} aria-hidden="true">{name}</span>}
      <span className={styles.stats}>
        {(Object.keys(values) as (keyof typeof values)[]).map(label =>
          <span key={label} aria-label={label + " " + values[label]} role="img">
            <svg aria-hidden="true" viewBox="0 0 24 24"><path d={icons[label]} /></svg>
            <small>{label}</small><strong>{values[label]}</strong>
          </span>)}
      </span>
    </>}
  </span>;
  return portrait ? <span className={styles.crop}>{face}</span> : face;
}
