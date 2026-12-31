"use client";

import Image from "next/image";
import { Fragment, useState } from "react";
import { cards } from "@/lib/characters";
import { EFFECT_TURNS, POISON_MAX_STACKS } from "@/lib/battle/v11/engine";
import type { Step, TargetKind } from "@/lib/battle/v11/types";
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

const targets: Record<TargetKind, string> = {
  enemy: "Врагу",
  enemies: "Всем врагам",
  ally: "Союзнику или себе",
  allies: "Всем союзникам и себе",
  self: "Себе",
};

function effect({kind, target, value}: Step) {
  const who = targets[target];
  switch (kind) {
    case "damage": return <span>{who} · {value} урона</span>;
    case "heal": return <span>{who} · лечение на {value} HP</span>;
    case "shield": return <><span>{who} · щит {value}</span><b>До поглощения</b></>;
    case "burn": return <span>{who} горение · {value} урона/ход</span>;
    case "poison": return <><span>{who} · яд, +1 стак</span><b>{value} урона/ход за стак · до {POISON_MAX_STACKS} стаков</b></>;
    case "regen": return <span>{who} · +{value} HP/ход</span>;
    case "atkup": return <span>{who} +{value} ATK</span>;
    case "spdup": return <span>{who} +{value} SPD</span>;
    case "weaken": return <span>{who} −{value} ATK</span>;
    case "slow": return <span>{who} −{value} SPD</span>;
  }
}

function duration(steps: readonly Step[]) {
  const timed = steps.filter(s => !["shield", "damage", "heal"].includes(s.kind));
  if (timed.length) {
    const many = timed.some(s => s.target === "allies" || s.target === "enemies")
      || new Set(timed.map(s => s.target)).size > 1;
    const labels: Partial<Record<Step["kind"], string>> = {
      atkup: "ATK", spdup: "SPD", regen: "Регенерация", weaken: "Ослабление", slow: "Замедление",
    };
    const label = timed.length === 1 ? labels[timed[0].kind] : undefined;
    return <b>{label ? label + " на" : "На"} {EFFECT_TURNS} своих хода {many ? "каждой цели" : "цели"}</b>;
  }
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

type Props = { id: string; mode?: "detail" | "mini" | "portrait" };

export function CardFace({id, mode = "mini"}: Props) {
  const card = catalog.get(id);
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
          {ability.steps.map((step,i) => <Fragment key={i}>{effect(step)}</Fragment>)}
          {duration(ability.steps)}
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
