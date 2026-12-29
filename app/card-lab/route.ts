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

export async function GET() {
  if (process.env.NODE_ENV !== "development" && process.env.VERCEL_ENV !== "preview") {
    return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  }
  const card = cards.find(item => item.id === "C005");
  if (!card) throw new Error("C005 отсутствует в каталоге");
  const { ability, stats } = card;
  const speed = ability.steps.find(s => s.kind === "spdup" && s.target === "allies");
  const burn = ability.steps.find(s => s.kind === "burn" && s.target === "enemies");
  if (!speed || !burn || ability.steps.length !== 2) throw new Error("Проверьте эффекты C005");

  const hpTest = stats.hp + 5;
  const speedTest = speed.value + 1;
  const speedText = (value: number) => `Всем союзникам и себе +${value} SPD`;
  const description = ability.text.split(" → ").map(line => {
    const test = line.replace(`SPD +${speed.value}`, `SPD +${speedTest}`);
    return `<p data-test="${escapeHtml(test)}">${escapeHtml(line)}</p>`;
  }).join("");
  const [css, script] = await Promise.all([
    readFile(join(process.cwd(), "app/card-lab/lab.module.css"), "utf8"),
    readFile(join(process.cwd(), "app/card-lab/controls.js"), "utf8"),
  ]);
  const html = `<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
  <title>${escapeHtml(card.name)} · Тест карты</title>
  <style>${css}</style>
</head>
<body>
<main class="lab" data-mini="false">
  <header><strong>НАШИ ЛЮДИ</strong><span>Тест карты</span></header>
  <nav aria-label="Вид карты">
    <button aria-pressed="false">Коллекция</button>
    <button aria-pressed="true">Карточка</button>
  </nav>
  <article class="card" aria-labelledby="title">
    <span class="art" style="background-image:url('/card-lab-assets/${encodeURIComponent(card.id)}-art.webp')"></span>
    <span class="frame" style="background-image:url('/card-lab-assets/${encodeURIComponent(card.rarity)}-frame.webp')"></span>
    <span class="heading">${escapeHtml(card.characterName)}</span>
    <span class="rarity">${escapeHtml(card.rarityName)}</span>
    <span class="cardId">${escapeHtml(card.id)}</span>
    <h1 class="title" id="title">${escapeHtml(card.name)}</h1>
    <span class="cost">${escapeHtml(ability.category)}　${ability.cost} ОД　КД ${ability.cooldown}</span>
    <span class="effects">
      <span data-test="${speedText(speedTest)}">${speedText(speed.value)}</span>
      <span>Всем врагам горение · ${burn.value} урона/ход</span>
      <b>На ${EFFECT_TURNS} своих хода каждой цели</b>
    </span>
    <span class="stats">
      ${stat("HP", stats.hp, hpTest)}${stat("ATK", stats.attack)}${stat("SPD", stats.speed)}
    </span>
    <button hidden aria-label="Открыть карту ${escapeHtml(card.name)}"></button>
  </article>
  <button class="toggle" aria-pressed="false" aria-label="Тест HP и бонуса SPD"
    data-test="Вернуть ${stats.hp} HP и +${speed.value} SPD">Тест HP и бонуса SPD</button>
  <output class="sr"></output>
  <details><summary>Как работает способность</summary>${description}</details>
</main>
<script>${script}</script>
</body></html>`;
  return new Response(html, { headers: {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "private, no-store",
    "X-Robots-Tag": "noindex, nofollow",
  } });
}
