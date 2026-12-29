import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { cards } from "@/lib/characters";
import type { Step, TargetKind } from "@/lib/battle/v11/types";
import { EFFECT_TURNS, POISON_MAX_STACKS } from "@/lib/battle/v11/engine";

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

const artIds = [
  "C001", "C002", "C003", "C004", "C005",
  "C006", "C007", "C008", "C009", "C010",
  "C011", "C012", "C013", "C014", "C015",
  "C016", "C017", "C018", "C019", "C020",
  "C021", "C022", "C023", "C024", "C025",
  "C026", "C027", "C028", "C029", "C030",
  "C031", "C032", "C033", "C034", "C035",
  "C036", "C037", "C038", "C039", "C040",
  "C041", "C042", "C043", "C044", "C045",
  "C046", "C047", "C048", "C049", "C050",
  "C051", "C052", "C053", "C054", "C055",
  "C056", "C057", "C058", "C059", "C060",
  "C061", "C062", "C063", "C064", "C065",
  "C066", "C067", "C068", "C069", "C070",
  "C071", "C072", "C073", "C074", "C075",
  "C076", "C077", "C078", "C079", "C080",
];

const targets: Record<TargetKind, string> = {
  enemy: "Врагу",
  enemies: "Всем врагам",
  ally: "Союзнику или себе",
  allies: "Всем союзникам и себе",
  self: "Себе",
};

function shortStep({kind, target, value}: Step, speedTest: boolean) {
  const who = targets[target];
  switch (kind) {
    case "damage": return `<span>${who} · ${value} урона</span>`;
    case "heal": return `<span>${who} · лечение на ${value} HP</span>`;
    case "shield": return `<span>${who} · щит ${value}</span><b>До поглощения</b>`;
    case "burn": return `<span>${who} горение · ${value} урона/ход</span>`;
    case "poison": return `<span>${who} · яд, +1 стак</span><b>${value} урона/ход за стак · до ${POISON_MAX_STACKS} стаков</b>`;
    case "regen": return `<span>${who} · +${value} HP/ход</span>`;
    case "atkup": return `<span>${who} +${value} ATK</span>`;
    case "spdup": {
      const test = speedTest ? ` data-test="${who} +${value + 1} SPD"` : "";
      return `<span${test}>${who} +${value} SPD</span>`;
    }
    case "weaken": return `<span>${who} −${value} ATK</span>`;
    case "slow": return `<span>${who} −${value} SPD</span>`;
  }
}

function effects(card: Card) {
  const steps = card.ability.steps;
  const lines = steps.map(step => shortStep(step, card.id === "C005"));
  const timed = steps.filter(s => !["shield", "damage", "heal"].includes(s.kind));
  if (timed.length) {
    const many = timed.some(s => s.target === "allies" || s.target === "enemies")
      || new Set(timed.map(s => s.target)).size > 1;
    const labels: Partial<Record<Step["kind"], string>> = {
      atkup: "ATK", spdup: "SPD", regen: "Регенерация", weaken: "Ослабление", slow: "Замедление",
    };
    const label = timed.length === 1 ? labels[timed[0].kind] : undefined;
    lines.push(`<b>${label ? label + " на" : "На"} ${EFFECT_TURNS} своих хода ${many ? "каждой цели" : "цели"}</b>`);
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
    return `<button ${attrs} aria-label="Открыть ${id} · ${escapeHtml(card.characterName)} · ${name} · HP ${stats.hp}, ATK ${stats.attack}, SPD ${stats.speed}">
      ${layers}
      ${view === "collection" ? `<span class="caption">${name}</span>` : ""}
    </button>`;
  }
  return `<article ${attrs} aria-labelledby="title-${id}">
    ${layers}
    <span class="heading"${card.characterName.length > 21 ? ' data-wide="true"' : ""}>${escapeHtml(card.characterName)}</span>
    <span class="rarity">${escapeHtml(card.rarityName)}</span>
    <h1 class="title" data-long="${card.name.length > 19}" data-wrap="${card.name.length > 26}" id="title-${id}">${name}</h1>
    <span class="cost"${rarity === "legendary" && ability.category.length > 10 ? ' data-wide="true"' : ""}>${escapeHtml(ability.category)}　${ability.cost} ОД　КД ${ability.cooldown}</span>
    <span class="effects"${ability.steps.length > 2 ? ' data-dense="true"' : ""}>${effects(card)}</span>
  </article>`;
}

function profile(card: Card) {
  const {ability, stats} = card;
  const speed = card.id === "C005" && ability.steps.find(s => s.kind === "spdup");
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
  const group = artIds.map(id => {
    const card = cards.find(item => item.id === id);
    if (!card) throw new Error(`${id} отсутствует в каталоге`);
    return card;
  });
  const byCharacter = new Map<string, Card[]>();
  for (const card of group) {
    const members = byCharacter.get(card.characterId) ?? [];
    members.push(card);
    byCharacter.set(card.characterId, members);
  }
  const groups = [...byCharacter.values()];
  const shortName = ({characterName}: Card) => {
    const [first, last] = characterName.split(" ");
    const nickname = characterName.match(/\(([^)]+)\)$/)?.[1];
    if (nickname) return nickname;
    const shared = groups.filter(([c]) => c.characterName.split(" ")[0] === first).length > 1;
    return shared && last ? `${first} ${last[0]}.` : first;
  };
  const filters = groups.map(([first]) =>
    `<button data-filter="${escapeHtml(first.characterId)}" title="${escapeHtml(first.characterName)}" aria-pressed="false">
      ${escapeHtml(shortName(first))}
    </button>`
  ).join("");
  const collection = groups.map(members => `
    <section data-character="${escapeHtml(members[0].characterId)}">
      <h2>${escapeHtml(members[0].characterName)}</h2>
      <div class="grid">${members.map(c => face(c, "collection")).join("")}</div>
    </section>`).join("");
  const participants = groups.map(([card]) =>
    `<option value="${escapeHtml(card.characterId)}">${escapeHtml(card.characterName)}</option>`
  ).join("");
  const pairs = groups.flatMap(([first], index) =>
    groups.slice(index + 1).map(([second]) => {
      const ids = [first.characterId, second.characterId].join(" ");
      const names = [first, second].map(shortName).join(" и ");
      return `<option value="${escapeHtml(ids)}">${escapeHtml(names)}</option>`;
    })
  );
  const arena = groups.map((members, index) => `
    <section data-team="${escapeHtml(members[0].characterId)}" ${index >= 2 ? "hidden" : ""}>
      <h2>${escapeHtml(members[0].characterName)}</h2>
      <div class="grid">${members.slice(-3).map(c => face(c, "arena")).join("")}</div>
    </section>`).join("");
  const [css, script] = await Promise.all([
    readFile(join(process.cwd(), "app/card-lab/lab.module.css"), "utf8"),
    readFile(join(process.cwd(), "app/card-lab/controls.js"), "utf8"),
  ]);
  const html = `<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
  <title>НАШИ ЛЮДИ · Тест карт</title>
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
    <h1>Коллекция · <span id="count" aria-live="polite">${group.length}</span></h1>
    <div class="filters" role="group" aria-label="Персонаж">
      <button data-filter="" aria-pressed="true">Все</button>${filters}
    </div>
    ${collection}
  </section>
  <div id="detail">${group.map(profile).join("")}</div>
  <section id="arena" hidden>
    <h1>Арена · 3 на 3</h1>
    <p>Пример расстановки. Нажмите на карту, чтобы открыть её.</p>
    <label for="participant">Первый персонаж</label>
    <select id="participant"><option value="">Все пары · ${pairs.length}</option>${participants}</select>
    <label for="pair">Пара на арене</label>
    <select id="pair">${pairs.join("")}</select>
    ${arena}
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
