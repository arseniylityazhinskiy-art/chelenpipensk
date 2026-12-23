/**
 * Прототип карточного боя «ЧленПипенск» — 3 на 3, режим C (общие тактические очки).
 *
 * Это только интерфейс: все правила берутся из tools/battle-sim-v3 (engine.ts, config.ts).
 * Ничего в правилах не меняется, никаких внешних запросов нет — всё считается в браузере.
 */
import { CHARACTERS, CARD_BY_ID, EFFECTS, ROLES, RULES, cardOf } from "../../battle-sim-v3/config.ts";
import {
  assertUniqueCharacters,
  canUseSpecial,
  createRng,
  createSession,
  legalTargets,
  sessionApply,
  sessionAuto,
  sessionNextActor,
  sessionOutcome,
  type BattleSession,
  type CardSpec,
  type Decision,
  type Fighter,
} from "../../battle-sim-v3/engine.ts";

type Rarity = "common" | "uncommon" | "rare" | "epic" | "legendary";

const RARITY_LABEL: Record<Rarity, string> = {
  common: "Обычная",
  uncommon: "Необычная",
  rare: "Редкая",
  epic: "Эпическая",
  legendary: "Легендарная",
};

const RARITY_ORDER: Rarity[] = ["common", "uncommon", "rare", "epic", "legendary"];

const ROLE_CLASS: Record<string, string> = { striker: "role-striker", guardian: "role-guardian", seer: "role-seer" };

type LogKind = "round" | "action" | "damage" | "heal" | "shield" | "effect" | "death" | "points" | "info" | "enemy";

type LogEntry = { kind: LogKind; text: string };

type UnitSnap = { hp: number; shield: number; alive: boolean; effects: Record<string, number> };

type Pending = { special: boolean } | null;

const state: {
  phase: "setup" | "battle" | "over";
  rarity: Rarity;
  picked: string[];
  session: BattleSession | null;
  activeUid: string | null;
  inspectUid: string | null;
  pending: Pending;
  busy: boolean;
  winner: 0 | 1 | "draw" | null;
  log: LogEntry[];
  battleIndex: number;
  myTeam: CardSpec[];
  enemyTeam: CardSpec[];
  lastRound: number;
} = {
  phase: "setup",
  rarity: "legendary",
  picked: [],
  session: null,
  activeUid: null,
  inspectUid: null,
  pending: null,
  busy: false,
  winner: null,
  log: [],
  battleIndex: 0,
  myTeam: [],
  enemyTeam: [],
  lastRound: 0,
};

const root = (): HTMLElement | null =>
  typeof document === "undefined" ? null : (document.getElementById("app") as HTMLElement | null);

/** Есть ли живая страница: в headless-прогоне интерфейс просто пропускается. */
const hasDom = (): boolean => root() !== null;

/** В браузере — с паузой, без страницы (смоук-прогон) — сразу. */
const schedule = (ms: number, fn: () => void): void => {
  if (hasDom()) window.setTimeout(fn, ms);
  else fn();
};

const escapeHtml = (value: string): string =>
  value.replace(/[&<>"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[char] as string);

/* ------------------------------------------------------------------ */
/* Сборка команды                                                      */
/* ------------------------------------------------------------------ */

function roleCount(ids: string[], role: string): number {
  return ids.filter((id) => CHARACTERS.find((character) => character.id === id)?.role === role).length;
}

function togglePick(id: string): void {
  const index = state.picked.indexOf(id);
  if (index >= 0) {
    state.picked.splice(index, 1);
    renderSetup();
    return;
  }
  if (state.picked.length >= RULES.teamSize) return;
  const role = CHARACTERS.find((character) => character.id === id)?.role;
  if (!role) return;
  if (roleCount(state.picked, role) >= RULES.maxPerRole) return;
  state.picked.push(id);
  renderSetup();
}

function randomTeamSpecs(exclude: string[] = []): CardSpec[] {
  const rng = createRng(`proto-${Date.now()}-${state.battleIndex}-${Math.random()}`);
  const pool = CHARACTERS.filter((character) => !exclude.includes(character.id));
  const chosen: CardSpec[] = [];
  let guard = 0;
  while (chosen.length < RULES.teamSize && guard++ < 500) {
    const character = pool[Math.floor(rng() * pool.length)];
    if (chosen.some((spec) => spec.characterId === character.id)) continue;
    if (roleCount(chosen.map((spec) => spec.characterId), character.role) >= RULES.maxPerRole) continue;
    chosen.push({ characterId: character.id, cardId: `v3:${character.id}:${state.rarity}` });
  }
  return chosen;
}

function randomPick(): void {
  state.picked = randomTeamSpecs().map((spec) => spec.characterId);
  renderSetup();
}

/* ------------------------------------------------------------------ */
/* Экран сборки команды                                                */
/* ------------------------------------------------------------------ */

function renderSetup(): void {
  const host = root();
  if (!host) return;
  const rarity = state.rarity;
  const chosenRoleLine = (["striker", "guardian", "seer"] as const)
    .map((role) => `${ROLES[role].name}: ${roleCount(state.picked, role)}/${RULES.maxPerRole}`)
    .join(" · ");

  host.innerHTML = `
    <div class="setup">
      <header class="setup-head">
        <div>
          <h1>ЧленПипенск — бой 3 на 3</h1>
          <p class="sub">Прототип на правилах v3, режим C: общий запас тактических очков команды.</p>
        </div>
        <div class="rarity-box">
          <label for="rarity">Редкость карт</label>
          <select id="rarity">
            ${RARITY_ORDER.map(
              (value) => `<option value="${value}"${value === rarity ? " selected" : ""}>${RARITY_LABEL[value]}</option>`,
            ).join("")}
          </select>
        </div>
      </header>

      <div class="rules-strip">
        <span>3 карты в команде</span>
        <span>не больше 2 карт одной роли</span>
        <span>очки: старт ${RULES.resource.pointsStart} из ${RULES.resource.pointsCap}, +${RULES.resource.pointsGain} за базовую атаку</span>
        <span>стоимость способности: ${Object.entries(RULES.resource.cost)
          .map(([key, value]) => `${RARITY_LABEL[key as Rarity]} ${value}`)
          .join(" · ")}</span>
      </div>

      <p class="pick-line">Выбрано <b>${state.picked.length}</b> из ${RULES.teamSize} · ${chosenRoleLine}</p>

      <div class="char-grid">
        ${CHARACTERS.map((character) => {
          const card = cardOf(character.id, rarity);
          const picked = state.picked.includes(character.id);
          const blocked =
            !picked &&
            (state.picked.length >= RULES.teamSize || roleCount(state.picked, character.role) >= RULES.maxPerRole);
          return `
            <button class="char ${picked ? "picked" : ""} ${blocked ? "blocked" : ""} ${ROLE_CLASS[character.role]}" data-char="${character.id}">
              <span class="char-name">${escapeHtml(character.name)}</span>
              <span class="char-meta">${ROLES[character.role].name} · ${character.hp} HP · ${character.attack} атака · ${character.speed} темп</span>
              <span class="char-ability"><b>«${escapeHtml(card.ability.name)}»</b> — ${escapeHtml(card.ability.text)}</span>
            </button>`;
        }).join("")}
      </div>

      <footer class="setup-foot">
        <button class="btn ghost" id="btn-random">Случайная команда</button>
        <button class="btn primary" id="btn-start" ${state.picked.length === RULES.teamSize ? "" : "disabled"}>
          В бой
        </button>
      </footer>
    </div>`;

  for (const button of host.querySelectorAll<HTMLButtonElement>("[data-char]")) {
    button.addEventListener("click", () => togglePick(button.dataset.char as string));
  }
  (document.getElementById("rarity") as HTMLSelectElement).addEventListener("change", (event) => {
    state.rarity = (event.target as HTMLSelectElement).value as Rarity;
    renderSetup();
  });
  document.getElementById("btn-random")?.addEventListener("click", randomPick);
  document.getElementById("btn-start")?.addEventListener("click", startBattle);
}

/* ------------------------------------------------------------------ */
/* Бой                                                                 */
/* ------------------------------------------------------------------ */

function startBattle(): void {
  if (state.picked.length !== RULES.teamSize) return;
  state.battleIndex += 1;
  state.myTeam = state.picked.map((id) => ({ characterId: id, cardId: `v3:${id}:${state.rarity}` }));
  assertUniqueCharacters(state.myTeam);
  state.enemyTeam = randomTeamSpecs(state.picked);
  state.session = createSession(state.myTeam, state.enemyTeam, `proto-${state.battleIndex}-${Date.now()}`, {
    resourceMode: "points",
    policies: ["balanced", "balanced"],
  });
  state.phase = "battle";
  state.activeUid = null;
  state.inspectUid = null;
  state.pending = null;
  state.busy = false;
  state.winner = null;
  state.log = [];
  state.lastRound = 0;
  renderBattle();
  addLog({ kind: "info", text: `Бой начался. Очков на старте: ${state.session.battle.points[0]}.` });
  nextTurn();
}

const battle = () => state.session?.battle ?? null;

function findFighter(uid: string): Fighter | undefined {
  const current = battle();
  if (!current) return undefined;
  return [...current.teams[0], ...current.teams[1]].find((fighter) => fighter.uid === uid);
}

function hasStun(fighter: Fighter): boolean {
  return fighter.effects.some((effect) => effect.id === "stun");
}

function snapshot(): { points: [number, number]; units: Record<string, UnitSnap> } {
  const current = battle();
  const units: Record<string, UnitSnap> = {};
  if (!current) return { points: [0, 0], units };
  for (const team of current.teams) {
    for (const fighter of team) {
      units[fighter.uid] = {
        hp: fighter.hp,
        shield: fighter.shield,
        alive: fighter.alive,
        effects: Object.fromEntries(fighter.effects.map((effect) => [effect.id, effect.turns])),
      };
    }
  }
  return { points: [current.points[0], current.points[1]], units };
}

function addLog(entry: LogEntry): void {
  state.log.push(entry);
  if (!hasDom()) return;
  const box = document.getElementById("log");
  if (!box) return;
  const line = document.createElement("div");
  line.className = `log-line log-${entry.kind}`;
  line.innerHTML = entry.text;
  box.append(line);
  box.scrollTop = box.scrollHeight;
}

function diffLines(before: ReturnType<typeof snapshot>, after: ReturnType<typeof snapshot>): LogEntry[] {
  const lines: LogEntry[] = [];
  for (const uid of Object.keys(after.units)) {
    const old = before.units[uid];
    const now = after.units[uid];
    const fighter = findFighter(uid);
    if (!old || !now || !fighter) continue;
    if (now.hp !== old.hp) {
      const delta = now.hp - old.hp;
      pendingHp.push({ uid, fromPct: Math.max(0, Math.round((old.hp / fighter.maxHp) * 100)) });
      if (delta < 0) {
        lines.push({ kind: "damage", text: `${escapeHtml(fighter.name)}: <b>−${-delta}</b> HP (${old.hp} → ${now.hp})` });
        showFloat(fighter, `−${-delta}`, "float-dmg");
      } else {
        lines.push({ kind: "heal", text: `${escapeHtml(fighter.name)}: <b>+${delta}</b> HP (${old.hp} → ${now.hp})` });
        showFloat(fighter, `+${delta}`, "float-heal");
      }
    }
    if (now.shield !== old.shield) {
      const delta = now.shield - old.shield;
      lines.push({
        kind: "shield",
        text: `${escapeHtml(fighter.name)}: щит ${delta > 0 ? "+" : "−"}${Math.abs(delta)} (${old.shield} → ${now.shield})`,
      });
    }
    for (const [effectId, turns] of Object.entries(now.effects)) {
      if (old.effects[effectId] === undefined) {
        const effect = EFFECTS[effectId as keyof typeof EFFECTS];
        lines.push({
          kind: "effect",
          text: `${escapeHtml(fighter.name)}: ${escapeHtml(effect?.name ?? effectId)} на ${turns} ${turns === 1 ? "ход" : "хода"}`,
        });
      }
    }
    for (const effectId of Object.keys(old.effects)) {
      if (now.effects[effectId] === undefined) {
        const effect = EFFECTS[effectId as keyof typeof EFFECTS];
        lines.push({ kind: "effect", text: `${escapeHtml(fighter.name)}: ${escapeHtml(effect?.name ?? effectId)} спало` });
      }
    }
    if (old.alive && !now.alive) lines.push({ kind: "death", text: `${escapeHtml(fighter.name)} выбывает из боя` });
  }
  if (after.points[0] !== before.points[0]) {
    const delta = after.points[0] - before.points[0];
    lines.push({
      kind: "points",
      text: `Очки команды: ${delta > 0 ? "+" : "−"}${Math.abs(delta)} (${before.points[0]} → ${after.points[0]} из ${RULES.resource.pointsCap})`,
    });
  }
  return lines;
}

const pendingFloats: Array<{ uid: string; text: string; className: string }> = [];
const pendingHp: Array<{ uid: string; fromPct: number }> = [];

/** Показать накопленные числа и проиграть анимацию полосы HP уже после перерисовки. */
function flushVisuals(): void {
  if (!hasDom()) {
    pendingFloats.length = 0;
    pendingHp.length = 0;
    return;
  }
  for (const item of pendingHp) {
    const bar = document.querySelector<HTMLElement>(`[data-uid="${item.uid}"] .hp-fill`);
    if (!bar) continue;
    const target = bar.style.width;
    bar.style.transition = "none";
    bar.style.width = `${item.fromPct}%`;
    requestAnimationFrame(() => {
      bar.style.transition = "";
      bar.style.width = target;
    });
  }
  pendingHp.length = 0;
  for (const item of pendingFloats) {
    const card = document.querySelector<HTMLElement>(`[data-uid="${item.uid}"]`);
    if (!card) continue;
    const span = document.createElement("span");
    span.className = `float ${item.className}`;
    span.textContent = item.text;
    card.append(span);
    window.setTimeout(() => span.remove(), 1100);
  }
  pendingFloats.length = 0;
}

function showFloat(fighter: Fighter, text: string, className: string): void {
  pendingFloats.push({ uid: fighter.uid, text, className });
}

function nextTurn(): void {
  const session = state.session;
  if (!session) return;
  if (session.battle.winner !== null) {
    finishBattle();
    return;
  }
  const actor = sessionNextActor(session);
  if (!actor) {
    finishBattle();
    return;
  }
  const current = session.battle;
  if (current.round !== state.lastRound) {
    state.lastRound = current.round;
    addLog({ kind: "round", text: `Раунд ${current.round} из ${RULES.maxRounds}` });
  }
  state.activeUid = actor.uid;
  if (hasStun(actor)) {
    sessionApply(session, { ability: actor.basic, special: false });
    addLog({ kind: "info", text: `${escapeHtml(actor.name)} оглушён и пропускает ход.` });
    renderBattle();
    flushVisuals();
    schedule(550, nextTurn);
    return;
  }
  if (actor.side === 0) {
    state.busy = false;
    renderBattle();
    return;
  }
  state.busy = true;
  renderBattle();
  schedule(650, () => aiTurn(actor));
}

function aiTurn(actor: Fighter): void {
  const session = state.session;
  if (!session || session.battle.winner !== null) {
    finishBattle();
    return;
  }
  const decision = sessionAuto(session);
  applyDecision(actor, decision);
}

function applyDecision(actor: Fighter, decision: Decision): void {
  const session = state.session;
  if (!session) return;
  const before = snapshot();
  sessionApply(session, decision);
  const after = snapshot();
  const title = decision.special
    ? `${escapeHtml(actor.name)} применяет «${escapeHtml(decision.ability.name)}»${decision.target ? ` → ${escapeHtml(decision.target.name)}` : ""}`
    : `${escapeHtml(actor.name)} бьёт базовой атакой${decision.target ? ` → ${escapeHtml(decision.target.name)}` : ""}`;
  addLog({ kind: actor.side === 0 ? "action" : "enemy", text: title });
  for (const line of diffLines(before, after)) addLog(line);
  state.pending = null;
  renderBattle();
  flushVisuals();
  if (session.battle.winner !== null || session.finished) {
    finishBattle();
    return;
  }
  state.busy = true;
  schedule(450, nextTurn);
}

function finishBattle(): void {
  const session = state.session;
  if (!session) return;
  const outcome = sessionOutcome(session);
  state.winner = outcome.winner;
  state.phase = "over";
  state.busy = false;
  state.activeUid = null;
  renderBattle();
  addLog({
    kind: "info",
    text: `Бой окончен: ${outcome.winner === 0 ? "победа" : outcome.winner === 1 ? "поражение" : "ничья"} · раундов ${outcome.rounds} · действий ${outcome.actions}.`,
  });
}

/* ------------------------------------------------------------------ */
/* Отрисовка боя                                                       */
/* ------------------------------------------------------------------ */

function abilityNeedsTarget(steps: unknown[]): boolean {
  for (const raw of steps) {
    const step = raw as { t: string; target?: string; options?: unknown[] };
    if (step.t === "chance" && step.options) {
      if (abilityNeedsTarget(step.options)) return true;
      continue;
    }
    if (step.t === "damage" && step.target !== "allEnemies") return true;
    if (step.t === "dispel") return true;
  }
  return false;
}

function cardHtml(fighter: Fighter, mine: boolean): string {
  const card = CARD_BY_ID[fighter.cardId];
  const cost = RULES.resource.cost[fighter.special.rarity as Rarity] ?? 0;
  const hpPercent = Math.max(0, Math.round((fighter.hp / fighter.maxHp) * 100));
  const active = state.activeUid === fighter.uid && state.phase === "battle";
  const targetable = state.pending !== null && fighter.side === 1 && fighter.alive && isLegalTarget(fighter);
  const classes = [
    "card",
    ROLE_CLASS[fighter.role],
    `rarity-${fighter.special.rarity}`,
    mine ? "mine" : "enemy",
    active ? "active" : "",
    !fighter.alive ? "dead" : "",
    targetable ? "targetable" : "",
    state.inspectUid === fighter.uid ? "inspected" : "",
  ].join(" ");
  return `
    <article class="${classes}" data-uid="${fighter.uid}">
      <div class="card-top">
        <span class="card-name">${escapeHtml(fighter.name)}</span>
        <span class="card-role">${ROLES[fighter.role].name}</span>
      </div>
      <div class="card-rarity">${RARITY_LABEL[fighter.special.rarity as Rarity] ?? ""}</div>
      <div class="hp-bar">
        <div class="hp-fill" style="width:${hpPercent}%"></div>
        <span class="hp-text">${fighter.hp} / ${fighter.maxHp}</span>
      </div>
      <div class="card-row">
        <span class="stat" title="Атака">⚔ ${Math.round(fighter.attack)}</span>
        <span class="stat" title="Защита">🛡 ${Math.round(fighter.defense)}</span>
        <span class="stat" title="Темп">⚡ ${Math.round(fighter.speed)}</span>
        ${fighter.shield > 0 ? `<span class="shield-chip">щит ${fighter.shield}</span>` : ""}
      </div>
      <div class="effects">
        ${fighter.effects
          .map(
            (effect) =>
              `<span class="effect ${EFFECTS[effect.id].kind === "buff" ? "buff" : "debuff"}" title="${escapeHtml(
                EFFECTS[effect.id].description,
              )}">${escapeHtml(EFFECTS[effect.id].name)} · ${effect.turns}</span>`,
          )
          .join("")}
      </div>
      <div class="card-ability">
        <span class="ability-cost">${cost}</span>
        <span class="ability-name">«${escapeHtml(fighter.special.name)}»</span>
      </div>
      <div class="card-detail">${escapeHtml(card?.ability.text ?? "")}</div>
    </article>`;
}

function isLegalTarget(target: Fighter): boolean {
  const session = state.session;
  const actor = state.activeUid ? findFighter(state.activeUid) : undefined;
  if (!session || !actor || !state.pending) return false;
  const legal = legalTargets(session.battle, actor, state.pending.special);
  return legal.some((unit) => unit.uid === target.uid);
}

function renderBattle(): void {
  const host = root();
  const session = state.session;
  if (!session || !host) return;
  const current = session.battle;
  const actor = state.activeUid ? findFighter(state.activeUid) : undefined;
  const points = current.points[0];
  const enemyPoints = current.points[1];
  const inspector = state.inspectUid ? findFighter(state.inspectUid) : undefined;

  const actionsHtml = (() => {
    if (state.phase === "over") {
      return `
        <div class="result ${state.winner === 0 ? "win" : state.winner === 1 ? "lose" : "draw"}">
          <h2>${state.winner === 0 ? "Победа" : state.winner === 1 ? "Поражение" : "Ничья"}</h2>
          <p>Раундов: ${current.round} · действий: ${current.actions}</p>
          <p>Урон: ваш ${Math.round(
            current.teams[0].reduce((sum, fighter) => sum + fighter.stats.damageDealt, 0),
          )} · противника ${Math.round(current.teams[1].reduce((sum, fighter) => sum + fighter.stats.damageDealt, 0))}</p>
          <button class="btn primary" id="btn-again">Ещё бой</button>
          <button class="btn ghost" id="btn-team">Сменить команду</button>
        </div>`;
    }
    if (!actor || actor.side !== 0) {
      return `<p class="wait">Ход противника…</p>`;
    }
    const cost = RULES.resource.cost[actor.special.rarity as Rarity] ?? 0;
    const affordable = canUseSpecial(current, actor);
    if (state.pending) {
      return `
        <p class="hint">Выберите цель: <b>${escapeHtml(actor.name)}</b> · ${state.pending.special ? "способность" : "базовая атака"}</p>
        <button class="btn ghost" id="btn-cancel">Отмена</button>`;
    }
    return `
      <p class="hint">Ход: <b>${escapeHtml(actor.name)}</b></p>
      <button class="btn" data-action="basic">Базовая атака <span class="btn-note">+${RULES.resource.pointsGain} очков</span></button>
      <button class="btn ${affordable ? "" : "disabled"}" data-action="special" ${affordable ? "" : "disabled"}>
        Способность «${escapeHtml(actor.special.name)}» <span class="btn-note">${cost} очков</span>
      </button>
      ${affordable ? "" : `<p class="hint small">Не хватает очков: нужно ${cost}, есть ${points}.</p>`}`;
  })();

  host.innerHTML = `
    <div class="battle">
      <div class="board">
        <div class="side-head">
          <span>Противник</span>
          <span class="enemy-pool">очки противника: ${enemyPoints}</span>
        </div>
        <div class="row">${current.teams[1].map((fighter) => cardHtml(fighter, false)).join("")}</div>

        <div class="center-strip">
          <div class="pool">
            <span class="pool-label">Тактические очки команды</span>
            <div class="pool-bar"><div class="pool-fill" style="width:${(points / RULES.resource.pointsCap) * 100}%"></div></div>
            <span class="pool-value">${points} / ${RULES.resource.pointsCap}</span>
          </div>
          <div class="round">Раунд ${current.round} / ${RULES.maxRounds}</div>
        </div>

        <div class="side-head"><span>Ваша команда</span><span class="muted">+${RULES.resource.pointsGain} очков за каждую базовую атаку</span></div>
        <div class="row">${current.teams[0].map((fighter) => cardHtml(fighter, true)).join("")}</div>
      </div>

      <aside class="panel">
        <div class="panel-block">
          <h3>Действие</h3>
          ${actionsHtml}
        </div>
        <div class="panel-block info">
          <h3>${inspector ? escapeHtml(inspector.name) : "Подсказка"}</h3>
          ${
            inspector
              ? `<p class="muted">${ROLES[inspector.role].name} · пассив: ${escapeHtml(ROLES[inspector.role].passive)} — ${escapeHtml(
                  ROLES[inspector.role].passiveText,
                )}</p>
                 <p class="muted"><b>Базовая:</b> ${escapeHtml(inspector.basic.name)}</p>
                 <p class="muted"><b>Способность «${escapeHtml(inspector.special.name)}»</b> (${RULES.resource.cost[inspector.special.rarity as Rarity]}): ${escapeHtml(inspector.special.text)}</p>`
              : `<p class="muted">Нажмите на карточку, чтобы увидеть её способность и пассив роли. Когда подходит ваш ход, выберите действие и цель.</p>`
          }
        </div>
        <div class="panel-block log-block">
          <h3>Ход боя</h3>
          <div class="log" id="log">
            ${state.log.map((entry) => `<div class="log-line log-${entry.kind}">${entry.text}</div>`).join("")}
          </div>
        </div>
      </aside>
    </div>`;

  const logBox = host.querySelector(".log");
  if (logBox) (logBox as HTMLElement).scrollTop = (logBox as HTMLElement).scrollHeight;
  wireBattleEvents();
}

function wireBattleEvents(): void {
  const host = root();
  if (!host) return;
  for (const card of host.querySelectorAll<HTMLElement>(".card")) {
    card.addEventListener("click", () => {
      const uid = card.dataset.uid as string;
      const fighter = findFighter(uid);
      if (!fighter) return;
      if (state.pending && fighter.side === 1 && isLegalTarget(fighter)) {
        commitPlayerAction(fighter);
        return;
      }
      state.inspectUid = state.inspectUid === uid ? null : uid;
      renderBattle();
    });
  }
  host.querySelectorAll<HTMLButtonElement>("[data-action]").forEach((button) => {
    button.addEventListener("click", () => {
      const special = button.dataset.action === "special";
      const actor = state.activeUid ? findFighter(state.activeUid) : undefined;
      if (!actor || state.busy) return;
      if (special && !canUseSpecial(state.session!.battle, actor)) return;
      if (abilityNeedsTarget(special ? actor.special.steps : actor.basic.steps)) {
        state.pending = { special };
        renderBattle();
        return;
      }
      // Способности без выбора цели (лечение, щиты, урон по всем) применяются сразу.
      actForPlayer(special, undefined);
    });
  });
  document.getElementById("btn-cancel")?.addEventListener("click", () => {
    state.pending = null;
    renderBattle();
  });
  document.getElementById("btn-again")?.addEventListener("click", () => {
    state.picked = state.myTeam.map((spec) => spec.characterId);
    startBattle();
  });
  document.getElementById("btn-team")?.addEventListener("click", () => {
    state.phase = "setup";
    state.session = null;
    state.log = [];
    renderSetup();
  });
}

function commitPlayerAction(target: Fighter | undefined): void {
  actForPlayer(Boolean(state.pending?.special), target?.uid);
}

/* ------------------------------------------------------------------ */
/* Управление боем (используется интерфейсом и headless-прогоном)        */
/* ------------------------------------------------------------------ */

/** Начать бой заданным составом (сторона игрока — первая). */
export function startBattleWith(specs: CardSpec[]): void {
  state.myTeam = specs;
  state.picked = specs.map((spec) => spec.characterId);
  state.rarity = (specs[0]?.cardId.split(":").pop() as Rarity) ?? state.rarity;
  startBattle();
}

/** Может ли игрок сейчас действовать и какие варианты доступны. */
export function playerTurn(): { name: string; special: boolean; cost: number; canSpecial: boolean } | null {
  const session = state.session;
  const actor = state.activeUid ? findFighter(state.activeUid) : undefined;
  if (!session || !actor || actor.side !== 0 || state.phase !== "battle" || state.busy) return null;
  return {
    name: actor.name,
    special: true,
    cost: RULES.resource.cost[actor.special.rarity as Rarity] ?? 0,
    canSpecial: canUseSpecial(session.battle, actor),
  };
}

/** Ход игрока: базовая атака или способность, при необходимости — с целью. */
export function actForPlayer(special: boolean, targetUid?: string): boolean {
  const session = state.session;
  const actor = state.activeUid ? findFighter(state.activeUid) : undefined;
  if (!session || !actor || actor.side !== 0 || state.phase !== "battle" || state.busy) return false;
  if (special && !canUseSpecial(session.battle, actor)) return false;
  const target = targetUid ? findFighter(targetUid) : undefined;
  if (abilityNeedsTarget(special ? actor.special.steps : actor.basic.steps)) {
    if (!target) return false;
    const legal = legalTargets(session.battle, actor, special);
    if (!legal.some((unit) => unit.uid === target.uid)) return false;
  }
  state.busy = true;
  state.pending = null;
  applyDecision(actor, { ability: special ? actor.special : actor.basic, special, target });
  return true;
}

export const prototypeState = state;

/** Отладочный доступ из консоли браузера: window.battlePrototype.state */
if (typeof window !== "undefined") {
  (window as unknown as Record<string, unknown>).battlePrototype = { state };
}

/* ------------------------------------------------------------------ */
/* Старт                                                               */
/* ------------------------------------------------------------------ */

function boot(): void {
  state.picked = randomTeamSpecs().map((spec) => spec.characterId);
  renderSetup();
}

if (hasDom()) boot();
