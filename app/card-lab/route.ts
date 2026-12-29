import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { cards } from "@/lib/characters";
import { EFFECT_TURNS } from "@/lib/battle/v11/engine";

// A standalone document avoids the root layout's Telegram session bootstrap.
export const dynamic = "force-dynamic";

function escapeHtml(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

const icons = {
  HP: "M12 21 3 12C-4 3 8 0 12 6c4-6 16-3 9 6Z",
  ATK: "M21 2 15 4 7 14 4 11 2 13 6 17 2 21 4 23 8 19 12 23 14 21 11 18 21 8Z",
  SPD: "M14 1 3 14h8l-2 9 12-14h-8Z",
};

function stat(label: keyof typeof icons, value: number, testValue = value) {
  return `<span>
    <svg aria-hidden="true" viewBox="0 0 24 24"><path d="${icons[label]}"/></svg>
    <small>${label}</small><strong data-test="${testValue}">${value}</strong>
  </span>`;
}

type Card = (typeof cards)[number];

function effects(card: Card) {
  const steps = card.ability.steps;
  const lines = steps.map(({kind, value, target}) => {
    const who = target === "ally" ? "Союзнику или себе" : "Всем союзникам и себе";
    if (kind === "shield" && (target === "ally" || target === "allies")) {
      return `<span>${who} · щит ${value}</span><b>До поглощения</b>`;
    }
    if (kind === "atkup" && target === "ally") {
      return `<span>${who} +${value} ATK</span>`;
    }
    if (kind === "spdup" && target === "allies") {
      return `<span data-test="${who} +${value + 1} SPD">${who} +${value} SPD</span>`;
    }
    if (kind === "burn" && target === "enemies") {
      return `<span>Всем врагам горение · ${value} урона/ход</span>`;
    }
    throw new Error(`Проверьте эффекты ${card.id}`);
  });
  if (steps.some(s => s.kind === "atkup")) {
    lines.push(`<b>ATK на ${EFFECT_TURNS} своих хода цели</b>`);
  } else if (steps.some(s => s.kind === "spdup")) {
    lines.push(`<b>На ${EFFECT_TURNS} своих хода каждой цели</b>`);
  }
  return lines.join("");
}

function face(card: Card, view: "detail" | "collection" | "arena") {
  const {id, rarity, stats, ability} = card;
  const detail = view === "detail";
  const name = escapeHtml(card.name);
  const layers = `
    <span class="art" style="background-image:url('/card-lab-assets/${encodeURIComponent(id)}-art.webp')"></span>
    <span class="frame" style="background-image:url('/card-lab-assets/${encodeURIComponent(rarity)}-frame.webp')"></span>
    <span class="cardId">${escapeHtml(id)}</span>
    <span class="stats">
      ${stat("HP", stats.hp, stats.hp + 5)}${stat("ATK", stats.attack)}${stat("SPD", stats.speed)}
    </span>`;
  const attrs = `class="card" data-id="${escapeHtml(id)}" data-rarity="${escapeHtml(rarity)}"`;
  if (!detail) {
    return `<button ${attrs} aria-label="Открыть ${id} · ${name} · HP ${stats.hp}, ATK ${stats.attack}, SPD ${stats.speed}">
      ${layers}
      ${view === "collection" ? `<span class="caption">${name}</span>` : ""}
    </button>`;
  }
  return `<article ${attrs} aria-labelledby="title-${id}">
    ${layers}
    <span class="heading">${escapeHtml(card.characterName)}</span>
    <span class="rarity">${escapeHtml(card.rarityName)}</span>
    <h1 class="title" id="title-${id}">${name}</h1>
    <span class="cost">${escapeHtml(ability.category)}　${ability.cost} ОД　КД ${ability.cooldown}</span>
    <span class="effects">${effects(card)}</span>
  </article>`;
}

function profile(card: Card) {
  const {ability, stats} = card;
  const speed = ability.steps.find(s => s.kind === "spdup");
  const description = ability.text.split(" → ").map(line => {
    const test = speed ? line.replace(`SPD +${speed.value}`, `SPD +${speed.value + 1}`) : line;
    return `<p data-test="${escapeHtml(test)}">${escapeHtml(line)}</p>`;
  }).join("");
  const label = speed ? "Тест HP и бонуса SPD" : "Тест HP +5";
  const reset = `Вернуть ${stats.hp} HP` + (speed ? ` и +${speed.value} SPD` : "");
  return `<section id="${card.id}" ${card.id === "C005" ? "" : "hidden"}>
    ${face(card, "detail")}
    <button class="toggle" aria-pressed="false" data-test="${reset}">${label}</button>
    <output class="sr"></output>
    <details><summary>Как работает способность</summary>${description}</details>
  </section>`;
}

export async function GET() {
  if (process.env.NODE_ENV !== "development" && process.env.VERCEL_ENV !== "preview") {
    return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  }
  const group = ["C001", "C002", "C003", "C004", "C005"].map(id => {
    const card = cards.find(item => item.id === id);
    if (!card) throw new Error(`${id} отсутствует в каталоге`);
    return card;
  });
  const team = (members: Card[]) => members.map(c => face(c, "arena")).join("");
  const [css, script] = await Promise.all([
    readFile(join(process.cwd(), "app/card-lab/lab.module.css"), "utf8"),
    readFile(join(process.cwd(), "app/card-lab/controls.js"), "utf8"),
  ]);
  const html = `<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
  <title>${escapeHtml(group[0].characterName)} · Тест карт</title>
  <style>${css}</style>
</head>
<body>
<main class="lab">
  <header><strong>НАШИ ЛЮДИ</strong><span>Тест карт</span></header>
  <nav aria-label="Вид карт">
    <button aria-controls="collection" aria-pressed="false">Коллекция</button>
    <button aria-controls="detail" aria-pressed="true">Карточка</button>
    <button aria-controls="arena" aria-pressed="false">Арена</button>
  </nav>
  <section id="collection" hidden>
    <h1>${escapeHtml(group[0].characterName)}</h1>
    <div class="grid">${group.map(c => face(c, "collection")).join("")}</div>
  </section>
  <div id="detail">${group.map(profile).join("")}</div>
  <section id="arena" hidden>
    <h1>Арена · 3 на 3</h1>
    <p>Пример расстановки. Нажмите на карту, чтобы открыть её.</p>
    <h2>Соперники</h2>
    <div class="grid">${team(group.slice(0, 3))}</div>
    <h2>Ваша команда</h2>
    <div class="grid">${team(group.slice(2))}</div>
  </section>
</main>
<script>${script}</script>
</body></html>`;
  return new Response(html, { headers: {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "private, no-store",
    "X-Robots-Tag": "noindex, nofollow",
  } });
}
