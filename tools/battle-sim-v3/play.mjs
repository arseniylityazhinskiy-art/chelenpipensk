/**
 * Текстовый интерактивный бой v3: один живой игрок против ИИ.
 *
 *   node --experimental-strip-types --disable-warning=MODULE_TYPELESS_PACKAGE_JSON \
 *     tools/battle-sim-v3/play.mjs --seed duel-1
 *
 * Игрок управляет стороной A: когда наступает ход его карты, он выбирает
 * действие и цель из пронумерованного списка и видит последствия хода.
 * Сторона B ходит по выбранной ИИ-политике (по умолчанию balanced).
 *
 * Модуль изолирован: к приложению не подключён.
 */
import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { CHARACTERS, EFFECTS, ROLES } from "./config.ts";
import {
  createSession,
  legalTargets,
  randomTeam,
  sessionApply,
  sessionAuto,
  sessionNextActor,
  sessionOutcome,
  createRng,
  team,
} from "./engine.ts";

const ACTION_COMMANDS = {
  a: "оставшуюся часть боя играет ИИ",
  q: "выйти из боя",
  s: "показать состояние команд",
  l: "показать журнал последних ходов",
};

function hpBar(fighter) {
  const share = Math.max(0, fighter.hp / fighter.maxHp);
  const width = 12;
  const filled = Math.round(share * width);
  return `${"█".repeat(filled)}${"░".repeat(width - filled)}`;
}

function effectLabel(fighter) {
  if (fighter.effects.length === 0) return "";
  return ` [${fighter.effects.map((effect) => `${EFFECTS[effect.id].name}·${effect.turns}`).join(", ")}]`;
}

function fighterLine(fighter) {
  const shield = fighter.shield > 0 ? ` +щит ${fighter.shield}` : "";
  const status = fighter.alive ? `${fighter.hp}/${fighter.maxHp}` : "выбыл";
  return `${fighter.name.padEnd(26)} ${hpBar(fighter)} ${status}${shield}${effectLabel(fighter)}`;
}

function snapshot(session) {
  const map = new Map();
  for (const fighter of [...session.battle.teams[0], ...session.battle.teams[1]]) {
    map.set(fighter.uid, {
      hp: fighter.hp,
      shield: fighter.shield,
      alive: fighter.alive,
      effects: new Map(fighter.effects.map((effect) => [effect.id, effect.turns])),
    });
  }
  return map;
}

function describeChanges(before, session) {
  const lines = [];
  for (const fighter of [...session.battle.teams[0], ...session.battle.teams[1]]) {
    const previous = before.get(fighter.uid);
    if (!previous) continue;
    if (previous.alive && !fighter.alive) {
      lines.push(`  ✖ ${fighter.name} выбывает`);
      continue;
    }
    if (fighter.hp !== previous.hp) {
      const delta = fighter.hp - previous.hp;
      lines.push(`  ${delta > 0 ? "＋" : "−"} ${fighter.name}: ${Math.abs(delta)} HP (${previous.hp} → ${fighter.hp})`);
    }
    if (fighter.shield !== previous.shield) {
      const delta = fighter.shield - previous.shield;
      lines.push(`  ${delta > 0 ? "＋" : "−"} ${fighter.name}: щит ${Math.abs(delta)} (${previous.shield} → ${fighter.shield})`);
    }
    for (const effect of fighter.effects) {
      if (!previous.effects.has(effect.id)) {
        lines.push(`  ✚ ${fighter.name}: ${EFFECTS[effect.id].name} на ${effect.turns} раунд(а)`);
      }
    }
    for (const [id] of previous.effects) {
      if (!fighter.effects.some((effect) => effect.id === id)) {
        lines.push(`  ✖ ${fighter.name}: ${EFFECTS[id].name} снят`);
      }
    }
  }
  return lines.length > 0 ? lines.join("\n") : "  …без видимых изменений";
}

function renderBoard(session) {
  const [left, right] = session.battle.teams;
  const lines = [];
  lines.push("");
  lines.push(`═══ Раунд ${session.battle.round} · ходов ${session.battle.actions} ═══`);
  lines.push("Ваша команда:");
  for (const fighter of left) lines.push(`  ${fighterLine(fighter)}`);
  lines.push("Противник:");
  for (const fighter of right) lines.push(`  ${fighterLine(fighter)}`);
  return lines.join("\n");
}

/** Список вариантов: действие × доступная цель. */
function buildOptions(session, actor) {
  const options = [];
  const canSpecial = actor.cooldown === 0 && !actor.effects.some((effect) => effect.id === "abilityBlock");
  const push = (decision, label) => options.push({ decision, label });
  const basic = actor.basic;
  const special = actor.special;

  const basicTargets = legalTargets(session.battle, actor, false);
  for (const target of basicTargets) {
    push(
      { ability: basic, special: false, target },
      `Удар (${basic.name}) → ${target.name} (${target.hp}/${target.maxHp}${target.shield ? `, щит ${target.shield}` : ""})`,
    );
  }
  if (canSpecial) {
    for (const target of legalTargets(session.battle, actor, true)) {
      push(
        { ability: special, special: true, target },
        `Способность «${special.name}» → ${target.name} (${target.hp}/${target.maxHp}${target.shield ? `, щит ${target.shield}` : ""})`,
      );
    }
  }
  return options;
}

export async function startPlay(options = {}) {
  const seed = options.seed ?? `play-${Date.now()}`;
  const rng = createRng(`${seed}-teams`);
  const ally = options.team ? team(options.team) : randomTeam(rng);
  const enemy = options.enemy ? team(options.enemy) : randomTeam(rng);
  const session = createSession(ally, enemy, seed, { policies: ["planner", options.ai ?? "balanced"] });
  const log = [];

  const rl = createInterface({ input, output });
  /**
   * Вопрос с защитой от закрытого stdin: если ввод закончился (например, при
   * прогоне через pipe), считаем это командой выхода, а не зависаем.
   */
  const ask = (text) =>
    new Promise((resolve) => {
      let settled = false;
      const finish = (value) => {
        if (settled) return;
        settled = true;
        rl.off("close", onClose);
        resolve(value);
      };
      const onClose = () => finish("q");
      rl.once("close", onClose);
      rl.question(text).then(finish, () => finish("q"));
    });
  output.write(`\nБой: ${ally.map((spec) => CHARACTERS.find((c) => c.id === spec.characterId).name).join(" + ")}`);
  output.write(`\nпротив: ${enemy.map((spec) => CHARACTERS.find((c) => c.id === spec.characterId).name).join(" + ")}`);
  output.write(`\nИИ противника: ${options.ai ?? "balanced"}. Команды: ${Object.entries(ACTION_COMMANDS).map(([key, text]) => `${key} — ${text}`).join("; ")}\n`);

  try {
    while (true) {
      const actor = sessionNextActor(session);
      if (!actor) break;
      const stunned = actor.effects.some((effect) => effect.id === "stun");
      if (actor.side === 1) {
        const before = snapshot(session);
        const decision = sessionAuto(session);
        sessionApply(session, decision);
        const changes = describeChanges(before, session);
        const line = `\nИИ: ${actor.name} → ${decision.special ? `«${decision.ability.name}»` : "удар"}${
          decision.target ? ` по ${decision.target.name}` : ""
        }\n${changes}`;
        log.push(line);
        output.write(line);
        continue;
      }

      output.write(renderBoard(session));
      output.write(`\nХод: ${actor.name} (${ROLES[actor.role].name})${actor.cooldown > 0 ? ` · способность через ${actor.cooldown}` : " · способность готова"}`);
      if (stunned) {
        output.write("\nКарта оглушена и пропускает ход.\n");
        sessionApply(session, { ability: actor.basic, special: false, target: undefined });
        continue;
      }
      const options2 = buildOptions(session, actor);
      if (options2.length === 0) {
        output.write("\nНет доступных целей.\n");
        sessionApply(session, { ability: actor.basic, special: false, target: undefined });
        continue;
      }
      let chosen = null;
      while (chosen === null) {
        output.write("\nВарианты:");
        options2.forEach((option, index) => output.write(`\n  ${index + 1}) ${option.label}`));
        output.write("\n\nВведите номер варианта (или h/a/s/l/q): ");
        const answer = (await ask("")).trim().toLowerCase();
        if (answer === "q") {
          output.write("\nБой прерван.\n");
          rl.close();
          return { aborted: true };
        }
        if (answer === "h") {
          output.write(`\n${Object.entries(ACTION_COMMANDS).map(([key, text]) => `${key} — ${text}`).join("\n")}\n`);
          continue;
        }
        if (answer === "s") {
          output.write(renderBoard(session));
          continue;
        }
        if (answer === "l") {
          output.write(`\n${log.slice(-6).join("\n") || "журнал пуст"}\n`);
          continue;
        }
        if (answer === "a") {
          output.write("\nДальше за вас играет ИИ.\n");
          while (true) {
            const next = sessionNextActor(session);
            if (!next) break;
            const before = snapshot(session);
            const decision = sessionAuto(session);
            sessionApply(session, decision);
            output.write(`\n${next.side === 0 ? "Ваша карта" : "ИИ"}: ${next.name} → ${decision.special ? `«${decision.ability.name}»` : "удар"}\n`);
            output.write(`${describeChanges(before, session)}\n`);
          }
          break;
        }
        const index = Number.parseInt(answer, 10);
        if (!Number.isFinite(index) || index < 1 || index > options2.length) {
          output.write("\nНет такого варианта.\n");
          continue;
        }
        chosen = options2[index - 1];
      }
      if (chosen === null) break;
      const before = snapshot(session);
      sessionApply(session, chosen.decision);
      const changes = describeChanges(before, session);
      const line = `\nВы: ${actor.name} → ${chosen.decision.special ? `«${chosen.decision.ability.name}»` : "удар"}\n${changes}`;
      log.push(line);
      output.write(line);
      if (session.finished) break;
    }
  } finally {
    if (!rl.closed) rl.close();
  }

  const outcome = sessionOutcome(session);
  const verdict = outcome.winner === 0 ? "ПОБЕДА" : outcome.winner === 1 ? "ПОРАЖЕНИЕ" : "НИЧЬЯ";
  output.write(`\n═══ Итог: ${verdict} · раундов ${outcome.rounds} · действий ${outcome.actions} ═══\n`);
  for (const fighter of outcome.fighters) {
    output.write(
      `  ${fighter.name.padEnd(26)} ${fighter.alive ? `${fighter.hp}/${fighter.maxHp}` : "выбыл"} · урона ${fighter.stats.damageDealt} · лечения ${fighter.stats.healingDone}\n`,
    );
  }
  return { winner: outcome.winner, rounds: outcome.rounds, actions: outcome.actions };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const value = (name, fallback) => {
    const index = args.indexOf(`--${name}`);
    return index >= 0 ? args[index + 1] : fallback;
  };
  const split = (raw) => (raw ? raw.split(",").map((id) => id.trim()).filter(Boolean) : undefined);
  startPlay({
    seed: value("seed", undefined),
    ai: value("ai", "balanced"),
    team: split(value("team", undefined)),
    enemy: split(value("enemy", undefined)),
  }).then((result) => {
    if (process.env.PLAY_EXIT_CODE) process.exitCode = result?.winner === 0 ? 0 : 1;
  });
}
