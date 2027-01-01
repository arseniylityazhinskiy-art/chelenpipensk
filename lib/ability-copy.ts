import { EFFECT_TURNS, POISON_MAX_STACKS } from "./battle/v11/engine";
import type { AbilityData, Step, TargetKind } from "./battle/v11/types";

const recipients: Record<TargetKind, string> = {
  enemy: "Выбранному врагу",
  enemies: "Всем врагам",
  ally: "Союзнику или себе",
  allies: "Всей команде",
  self: "Себе",
};

function describe({kind, target, value}: Step) {
  const who = recipients[target];
  const to = who.toLowerCase();
  const victim = target === "enemies" ? "всех врагов" : "выбранного врага";
  const each = target === "enemies" ? "Каждый" : "Он";
  const line = (short: string, full: string) => ({
    short: `${who} · ${short}`, full: `${full}.`,
  });
  switch (kind) {
    case "damage": return line(`${value} урона`, target === "enemies"
      ? `Одновременно наносит всем врагам по ${value} урона` : `Наносит ${to} ${value} урона`);
    case "heal": return line(`+${value} здоровья`, `Восстанавливает ${to} до ${value} здоровья`);
    case "shield": return line(`щит ${value}`, `Даёт ${to} щит на ${value} урона`);
    case "burn": return line(`огонь −${value}/ход`, `Поджигает ${victim}. ${each} получает ${value} урона в начале своего хода даже через щит и защиту`);
    case "poison": return line("яд +1", `Добавляет ${to} одну дозу яда. В начале каждого своего хода цель получает ${value} ед. урона за дозу даже через щит и защиту`);
    case "regen": return line(`+${value} здоровья/ход`, `Даёт ${to} регенерацию. В начале своего хода боец восстанавливает до ${value} здоровья`);
    case "atkup": return line(`атака +${value}`, `Повышает ${to} атаку на ${value}`);
    case "spdup": return line(`скорость +${value}`, `Повышает ${to} скорость на ${value}`);
    case "weaken": return line(`атака −${value}`, `Снижает ${to} атаку на ${value}`);
    case "slow": return line(`скорость −${value}`, `Снижает ${to} скорость на ${value}`);
  }
}

export function formatAbility({steps, cost, cooldown}: AbilityData) {
  const parts = steps.map(describe);
  const has = (kind: Step["kind"]) => steps.some(step => step.kind === kind);
  const timed = steps.some(s => !["damage", "heal", "shield"].includes(s.kind));
  const notes: string[] = [];
  if (steps.some(s => s.target === "allies")) notes.push("Боец помогает и себе.");
  if (has("shield")) notes.push("Щит действует до поглощения урона. Новый щит заменяет остаток, только если он сильнее.");
  if (timed) notes.push(`Эффекты${has("shield") ? ", кроме щита," : ""} действуют ${EFFECT_TURNS} хода каждого затронутого бойца. Повтор обновляет срок${has("poison") ? "" : ", не усиливая эффект"}.`);
  if (has("poison")) notes.push(`Только яд накапливается — до ${POISON_MAX_STACKS} доз.`);
  if (has("spdup") || has("slow")) notes.push("Скорость меняет очерёдность со следующего раунда.");
  const price = `${cost} ${cost === 1 ? "очко" : "очка"} действия`;
  const delay = `Перезарядка — ${cooldown} хода этого бойца`;
  const lines = parts.map(p => p.full);
  return { price, delay, lines, notes, short: parts.map(p => p.short),
    text: [...lines, ...notes].join(" ") };
}
