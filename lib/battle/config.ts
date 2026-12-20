/**
 * Конфигурация боевой системы v3, перенесённая в приложение.
 *
 * Утверждённые правила боя не изменены: числа, наборы способностей, эффекты и
 * роли скопированы из tools/battle-sim-v3/config.ts без правок логики. Отличия
 * только в источнике карт:
 *
 * - раньше карты синтезировались с идентификаторами "v3:<персонаж>:<редкость>";
 * - теперь каждая карта персонажа и редкости — реальная карта каталога 1.5
 *   (C001…C080): id и название берутся из lib/catalog.json;
 * - перезарядка способности берётся из каталога (2/2/3/3/4) и сверяется с
 *   утверждённой таблицей RARITY_COOLDOWN тестами и validateConfig().
 *
 * Правила, как и прежде:
 * - раунды вместо шкалы хода: каждая живая карта действует один раз за раунд,
 *   скорость влияет только на порядок, а не на количество действий;
 * - способности бывают уроном, лечением, щитами, усилениями, ослаблениями,
 *   контролем и массовыми эффектами;
 * - редкость карты усиливает один и тот же набор персонажа (tier 0 → 4);
 * - в команде не может быть двух карт одного персонажа;
 * - лечение слабеет к концу боя, урон растёт — бесконечных циклов нет.
 */
import { CATALOG_CARDS, CATALOG_RARITY_COOLDOWN, catalogCardOf, type CatalogCard } from "./catalog-cards";

export type Role = "striker" | "guardian" | "seer";
export type Rarity = "common" | "uncommon" | "rare" | "epic" | "legendary";

export type EffectId =
  | "attackUp"
  | "defenseUp"
  | "speedUp"
  | "taunt"
  | "retribution"
  | "hot"
  | "attackDown"
  | "defenseDown"
  | "speedDown"
  | "stun"
  | "abilityBlock"
  | "healBlock"
  | "dot";

export type EffectDef = {
  kind: "buff" | "debuff";
  name: string;
  atk?: number;
  def?: number;
  spd?: number;
  description: string;
};

export type Step =
  | { t: "damage"; mult: number; hits: number; target: "enemy" | "allEnemies"; direct?: boolean }
  | { t: "heal"; pct: number; target: "lowestAlly" | "allAllies" | "self" | "ally" }
  | { t: "shield"; pct: number; target: "self" | "allAllies" | "lowestAlly" }
  | { t: "effect"; effect: EffectId; turns: number; target: "enemy" | "allEnemies" | "self" | "allAllies" | "ally" }
  | { t: "cleanse"; count: number; target: "ally" | "allAllies" | "self" }
  | { t: "dispel"; count: number }
  | { t: "chance"; options: Step[][] };

export type Ability = {
  cardId: string;
  name: string;
  rarity: Rarity | "basic";
  cooldown: number;
  steps: Step[];
  text: string;
};

export type CardDef = {
  id: string;
  characterId: string;
  name: string;
  rarity: Rarity;
  ability: Ability;
};

export type CharacterDef = {
  id: string;
  name: string;
  role: Role;
  hp: number;
  attack: number;
  defense: number;
  speed: number;
  basicName: string;
  basicSteps: Step[];
  kit: (tier: number) => Step[];
};

export const RULES = {
  /** Размер команды: 3 карты, все в бою одновременно. */
  teamSize: 3,
  /** Не больше двух карт одной роли: запрещает «три танка» и «три штурмовика». */
  maxPerRole: 2,
  /** Экспериментальный флаг: разрешить до двух копий одного персонажа (по умолчанию выключен). */
  allowDuplicates: false,
  /**
   * Экспериментальное правило выбора цели (по умолчанию — как решает политика).
   * Нужно, чтобы измерить, насколько вообще важен выбор цели.
   */
  targetRule: "policy" as "policy" | "weakestHp" | "strongestAttack" | "random",
  /** Раундов до принудительного финала. */
  maxRounds: 10,
  /** Смягчение урона защитой: attack × K / (K + defense). */
  armorConstant: 300,
  /** Крит: шанс и множитель. */
  critChance: 0.12,
  critMultiplier: 1.6,
  /** «Казнь» штурмовика. */
  executeThreshold: 0.3,
  executeBonus: 0.3,
  /** «Натиск»: мягкий рост урона с 2-го раунда и резкий — с 4-го. */
  escalationStartRound: 2,
  escalationPerRound: 0.1,
  escalationLateRound: 4,
  escalationLatePerRound: 0.6,
  /** «Увядание»: с 3-го раунда лечение слабеет на 20% за раунд, но не ниже 35%. */
  healDecayStartRound: 3,
  healDecayPerRound: 0.2,
  healDecayFloor: 0.35,
  /** Ограничение щита: не больше 30% максимума HP. */
  shieldCap: 0.3,
  /** Длительность эффектов по умолчанию указана в картах, в раундах. */
  retributionMult: 0.35,
  dotPercent: 0.04,
  hotPercent: 0.05,
  /** Разброс инициативы внутри раунда: порядок не детерминирован. */
  /** Разброс инициативы в процентах: чем выше, тем меньше скорость решает бой. */
  initiativeJitter: 80,
  /** Щит хранителя на старте боя. */
  guardianShield: 0.12,
  /** Бонус провидца к инициативе союзника, которого он усилил. */
  /** Провидец даёт усиленному/вылеченному союзнику +8% инициативы до конца раунда. */
  seerInitiativeBonus: 0.08,
  /** Сколько секунд отводится на одно действие (для пересчёта в минуты). */
  secondsPerAction: 6,
  /** Бой считается «быстрым», если карта погибла раньше этого раунда. */
  burstRound: 3,
  /**
   * Экспериментальная ресурсная система способностей.
   * По умолчанию — "cooldown": обычная v3 с автоматической перезарядкой.
   * "energy" — у каждой карты своя энергия, базовая атака её копит.
   * "points" — общий запас тактических очков на команду.
   */
  resourceMode: "cooldown" as "cooldown" | "energy" | "points",
  resource: {
    /** Энергия карты: старт, прибавка за базовую атаку, потолок. */
    energyStart: 40,
    energyGain: 40,
    energyCap: 160,
    /** Тактические очки команды: старт, прибавка за базовую атаку, потолок. */
    pointsStart: 30,
    pointsGain: 25,
    pointsCap: 200,
    /** Стоимость способности по редкости карты. */
    cost: { common: 60, uncommon: 70, rare: 80, epic: 90, legendary: 100 },
    /** Прибавка энергии/очков от эффекта «Темп ↑» и потеря от «Темп ↓». */
    speedUpBonus: 15,
    /** Сколько пользы (в единицах оценки ИИ) стоит одна единица ресурса, по режимам. */
    pricePerPoint: { cooldown: 1, energy: 0.6, points: 1.2 } as Record<string, number>,
  },
};

export const EFFECTS: Record<EffectId, EffectDef> = {
  attackUp: { kind: "buff", name: "Атака ↑", atk: 1.3, description: "+30% атаки." },
  defenseUp: { kind: "buff", name: "Защита ↑", def: 1.4, description: "+40% защиты." },
  speedUp: { kind: "buff", name: "Темп ↑", spd: 1.25, description: "Карта ходит раньше в своей команде, способность восстанавливается на 1 быстрее." },
  taunt: { kind: "buff", name: "Провокация", description: "Противники обязаны бить эту карту базовыми атаками." },
  retribution: { kind: "buff", name: "Ответный удар", description: "Отвечает ударом на 35% атаки на одиночную атаку." },
  hot: { kind: "buff", name: "Регенерация", description: "Восстанавливает 5% HP в начале своего хода." },
  attackDown: { kind: "debuff", name: "Атака ↓", atk: 0.75, description: "−25% атаки." },
  defenseDown: { kind: "debuff", name: "Защита ↓", def: 0.7, description: "−30% защиты." },
  speedDown: { kind: "debuff", name: "Темп ↓", spd: 0.8, description: "Карта ходит позже в своей команде, способность восстанавливается на 1 медленнее." },
  stun: { kind: "debuff", name: "Оглушение", description: "Пропускает свой ход." },
  abilityBlock: { kind: "debuff", name: "Блок способностей", description: "Может только базовую атаку." },
  healBlock: { kind: "debuff", name: "Блок лечения", description: "Не получает лечения." },
  dot: { kind: "debuff", name: "Кровотечение", description: "−4% HP в начале своего хода." },
};

export const ROLES: Record<Role, { name: string; passive: string; passiveText: string }> = {
  striker: {
    name: "Штурмовик",
    passive: "Казнь",
    passiveText: "+30% урона по цели с HP не выше 30%.",
  },
  guardian: {
    name: "Хранитель",
    passive: "Стойкость",
    passiveText: "Начинает бой со щитом на 12% максимума HP.",
  },
  seer: {
    name: "Провидец",
    passive: "Резонанс",
    passiveText: "Союзник, которого он усилил или вылечил, получает +2 инициативы до конца раунда.",
  },
};

export const RARITY_COOLDOWN: Record<Rarity, number> = {
  common: 2,
  uncommon: 2,
  rare: 3,
  epic: 3,
  legendary: 4,
};

const hit = (mult: number, hits = 1, target: "enemy" | "allEnemies" = "enemy", direct = false): Step => ({
  t: "damage",
  mult,
  hits,
  target,
  direct,
});
const heal = (pct: number, target: "lowestAlly" | "allAllies" | "self" | "ally" = "lowestAlly"): Step => ({ t: "heal", pct, target });
const shield = (pct: number, target: "self" | "allAllies" | "lowestAlly" = "self"): Step => ({ t: "shield", pct, target });
const buff = (effect: EffectId, turns: number, target: "self" | "allAllies" | "ally" = "self"): Step => ({
  t: "effect",
  effect,
  turns,
  target,
});
const debuff = (effect: EffectId, turns: number, target: "enemy" | "allEnemies" = "enemy"): Step => ({
  t: "effect",
  effect,
  turns,
  target,
});
const dispel = (count = 1): Step => ({ t: "dispel", count });
const cleanse = (count = 1, target: "ally" | "allAllies" = "ally"): Step => ({ t: "cleanse", count, target });

/**
 * Наборы способностей: одна и та же идея персонажа на всех редкостях,
 * с усилением от обычной к легендарной (tier 0 → 4).
 */
const KITS: Record<string, (tier: number) => Step[]> = {
  // Штурмовики
  anton_mosalev: (t) => [
    hit(0.58, t === 0 ? 1 : t === 1 ? 2 : 3),
    debuff("dot", t >= 3 ? 3 : 2),
    ...(t >= 4 ? [buff("attackUp", 2, "self")] : []),
  ],
  timur_golubenkov: (t) => [
    hit(1.3 + 0.09 * t, 1, "enemy", true),
    ...(t >= 3 ? [debuff("defenseDown", 2)] : []),
    ...(t >= 4 ? [buff("speedUp", 2, "self")] : []),
  ],
  gleb_kozlenko: (t) => [
    hit(1.1 + 0.08 * t),
    ...(t >= 2 ? [debuff("attackDown", 2)] : []),
    ...(t >= 4 ? [dispel(1)] : []),
  ],
  anatoly_losev: (t) => [
    hit(0.55 + 0.05 * t, 1, "allEnemies"),
    ...(t >= 3 ? [debuff("dot", 2, "allEnemies")] : []),
    ...(t >= 4 ? [buff("attackUp", 2, "self")] : []),
  ],
  vanya_dyba: (t) => [
    buff("attackUp", 2, "self"),
    hit(0.8 + 0.06 * t),
    ...(t >= 3 ? [buff("speedUp", 2, "self")] : []),
    ...(t >= 4 ? [hit(0.45)] : []),
  ],
  arseniy_lityazhinsky: (t) => [
    hit(1.05 + 0.06 * t),
    debuff("attackDown", 2),
    ...(t >= 3 ? [debuff("defenseDown", 2)] : []),
    ...(t >= 2 ? [heal(0.1, "self")] : []),
  ],

  // Хранители
  danila_polushin: (t) => [
    buff("taunt", 1, "self"),
    hit(0.6 + 0.04 * t),
    shield(0.055 + 0.013 * t, "self"),
    ...(t >= 3 ? [heal(0.08, "self")] : []),
    ...(t >= 4 ? [buff("retribution", 2, "self")] : []),
  ],
  mikhail_sokolov: (t) => [
    hit(0.7 + 0.04 * t),
    shield(0.065 + 0.012 * t, "allAllies"),
    ...(t >= 2 ? [buff("defenseUp", 2, "allAllies")] : []),
    ...(t >= 4 ? [cleanse(1, "allAllies")] : []),
  ],
  vitaly_yudkin: (t) => [
    ...(t >= 1 ? [debuff("stun", 1)] : []),
    debuff("attackDown", 2),
    hit(0.85 + 0.05 * t),
    ...(t >= 2 ? [shield(0.05, "self")] : []),
    ...(t >= 3 ? [debuff("speedDown", 2)] : []),
  ],
  anatoly_bragin: (t) => [
    hit(0.85 + 0.05 * t),
    buff("retribution", 1, "self"),
    ...(t >= 3 ? [debuff("attackDown", 2)] : []),
    ...(t >= 4 ? [buff("defenseUp", 2, "self")] : []),
  ],

  // Провидцы
  nikita_bogadov: (t) => [
    hit(0.7 + 0.03 * t),
    heal(0.18 + 0.02 * t),
    ...(t >= 1 ? [buff("hot", 2, "ally")] : []),
    ...(t >= 3 ? [cleanse(1)] : []),
    ...(t >= 4 ? [buff("attackUp", 2, "ally")] : []),
  ],
  sergey_ilyukhin: (t) => [
    hit(0.42 + 0.03 * t, 1, "allEnemies"),
    heal(0.12 + 0.015 * t, "allAllies"),
    ...(t >= 2 ? [shield(0.04, "allAllies")] : []),
    ...(t >= 4 ? [buff("speedUp", 2, "allAllies")] : []),
  ],
  nikita_yudaev: (t) => [
    buff("attackUp", 2, "allAllies"),
    hit(0.55 + 0.03 * t),
    ...(t >= 2 ? [heal(0.07 + 0.01 * t, "lowestAlly")] : []),
    ...(t >= 3 ? [buff("defenseUp", 2, "allAllies")] : []),
  ],
  sergey_feoktistov: (t) => [
    hit(0.44 + 0.03 * t),
    debuff("attackDown", 2, t >= 3 ? "allEnemies" : "enemy"),
    ...(t >= 2 ? [debuff("dot", 2, t >= 3 ? "allEnemies" : "enemy")] : []),
    ...(t >= 4 ? [debuff("healBlock", 2)] : []),
  ],
  maxim_sapozhnikov: (t) => [
    dispel(1),
    hit(0.75 + 0.05 * t),
    ...(t >= 3 ? [buff("attackUp", 2, "allAllies")] : []),
    ...(t >= 4 ? [cleanse(1, "allAllies")] : []),
  ],
  pavel_ilyin: (t) => [
    hit(1.05 + 0.1 * t),
    {
      t: "chance",
      options: [
        [heal(0.18 + 0.02 * t)],
        [buff(t >= 3 ? "attackUp" : "hot", 2, "allAllies")],
        [debuff("attackDown", 2)],
      ],
    },
    ...(t >= 4 ? [{ t: "chance" as const, options: [[debuff("stun", 1)], [dispel(1)]] }] : []),
  ],
};

const STATS: Record<string, { hp: number; attack: number; defense: number; speed: number }> = {
  // Штурмовики: много урона, мало живучести, ходят первыми.
  anton_mosalev: { hp: 1042, attack: 135, defense: 45, speed: 110 },
  timur_golubenkov: { hp: 1056, attack: 143, defense: 42, speed: 112 },
  gleb_kozlenko: { hp: 1065, attack: 139, defense: 48, speed: 106 },
  anatoly_losev: { hp: 1025, attack: 123, defense: 50, speed: 108 },
  vanya_dyba: { hp: 1083, attack: 126, defense: 52, speed: 105 },
  arseniy_lityazhinsky: { hp: 1109, attack: 132, defense: 54, speed: 104 },
  // Хранители: живучие, урон низкий, инициатива ниже.
  danila_polushin: { hp: 1030, attack: 89, defense: 72, speed: 98 },
  mikhail_sokolov: { hp: 989, attack: 88, defense: 68, speed: 100 },
  vitaly_yudkin: { hp: 1046, attack: 105, defense: 66, speed: 101 },
  anatoly_bragin: { hp: 1185, attack: 130, defense: 67, speed: 99 },
  // Провидцы: середина по живучести, полезные эффекты.
  nikita_bogadov: { hp: 1137, attack: 130, defense: 60, speed: 103 },
  sergey_ilyukhin: { hp: 1139, attack: 124, defense: 62, speed: 101 },
  nikita_yudaev: { hp: 1105, attack: 122, defense: 58, speed: 102 },
  sergey_feoktistov: { hp: 1013, attack: 109, defense: 56, speed: 105 },
  maxim_sapozhnikov: { hp: 1114, attack: 127, defense: 57, speed: 104 },
  pavel_ilyin: { hp: 1064, attack: 126, defense: 55, speed: 107 },
};

const META: Array<{ id: string; name: string; role: Role; basicName: string; basicSteps: Step[] }> = [
  { id: "anton_mosalev", name: "Антон Мосалев", role: "striker", basicName: "Панч", basicSteps: [hit(1.0)] },
  { id: "timur_golubenkov", name: "Тимур Голубёнков", role: "striker", basicName: "Рефлекс", basicSteps: [hit(1.0)] },
  { id: "gleb_kozlenko", name: "Глеб Козленко", role: "striker", basicName: "Нашёл дешевле", basicSteps: [hit(1.0)] },
  { id: "anatoly_losev", name: "Анатолий Лосев", role: "striker", basicName: "Бита", basicSteps: [hit(1.0)] },
  { id: "vanya_dyba", name: "Ваня Дыба", role: "striker", basicName: "Импров", basicSteps: [hit(1.0)] },
  { id: "arseniy_lityazhinsky", name: "Арсений Литяжинский", role: "striker", basicName: "Питч", basicSteps: [hit(1.0)] },
  { id: "danila_polushin", name: "Данила Полушин", role: "guardian", basicName: "Таран", basicSteps: [hit(1.0)] },
  { id: "mikhail_sokolov", name: "Михаил Соколов", role: "guardian", basicName: "Патч", basicSteps: [hit(1.0)] },
  { id: "vitaly_yudkin", name: "Виталий Юдкин (Депутат)", role: "guardian", basicName: "Слово", basicSteps: [hit(1.0)] },
  { id: "anatoly_bragin", name: "Анатолий Брагин", role: "guardian", basicName: "По одной", basicSteps: [hit(1.0)] },
  { id: "nikita_bogadov", name: "Никита Богадов (Бага)", role: "seer", basicName: "Напиток", basicSteps: [hit(0.95)] },
  { id: "sergey_ilyukhin", name: "Сергей Ильюхин", role: "seer", basicName: "Водички", basicSteps: [hit(0.95)] },
  { id: "nikita_yudaev", name: "Никита Юдаев", role: "seer", basicName: "Стафло под рукой", basicSteps: [hit(0.95)] },
  { id: "sergey_feoktistov", name: "Сергей Феоктистов", role: "seer", basicName: "Реплика в чат", basicSteps: [hit(0.95)] },
  { id: "maxim_sapozhnikov", name: "Максим Сапожников", role: "seer", basicName: "Приказ", basicSteps: [hit(0.95)] },
  { id: "pavel_ilyin", name: "Павел Ильин", role: "seer", basicName: "Ставка", basicSteps: [hit(0.95)] },
];

export const CHARACTERS: CharacterDef[] = META.map((meta) => ({
  ...meta,
  ...STATS[meta.id],
  kit: KITS[meta.id],
}));

export const CHARACTER_BY_ID: Record<string, CharacterDef> = Object.fromEntries(
  CHARACTERS.map((character) => [character.id, character]),
);

const RARITIES: Rarity[] = ["common", "uncommon", "rare", "epic", "legendary"];

function describeStep(step: Step): string {
  switch (step.t) {
    case "damage": {
      const pct = Math.round(step.mult * 100);
      const area = step.target === "allEnemies" ? " всем противникам" : "";
      const hits = step.hits > 1 ? `, ${step.hits} раза` : "";
      const direct = step.direct ? " (прямой, игнорирует защиту)" : "";
      return `удар ${pct}% атаки${hits}${area}${direct}`;
    }
    case "heal":
      return `лечение ${Math.round(step.pct * 100)}% HP${step.target === "allAllies" ? " всей команде" : step.target === "self" ? " себе" : " союзнику"}`;
    case "shield":
      return `щит ${Math.round(step.pct * 100)}% HP${step.target === "allAllies" ? " всей команде" : step.target === "self" ? " себе" : " союзнику"}`;
    case "effect": {
      const effect = EFFECTS[step.effect];
      const target =
        step.target === "allEnemies" ? " всем противникам" : step.target === "allAllies" ? " всей команде" : "";
      return `${effect.name.toLowerCase()}${target} на ${step.turns} ${step.turns === 1 ? "раунд" : "раунда"}`;
    }
    case "cleanse":
      return `снятие ${step.count} ослабления${step.target === "allAllies" ? " с команды" : " с союзника"}`;
    case "dispel":
      return `снятие ${step.count} усиления с цели`;
    case "chance": {
      const variants = step.options.map((option) => option.map(describeStep).join(", "));
      return `один из трёх исходов (${variants.join(" / ")})`;
    }
  }
}

export function describeAbility(steps: Step[]): string {
  const parts = steps.map(describeStep);
  const text = parts.join("; ");
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
}

/**
 * Боевые карты: по одной на каждую карту каталога.
 *
 * Название и идентификатор — из каталога 1.5, механика — утверждённый набор
 * персонажа для соответствующей редкости. Поэтому одна и та же карта каталога
 * однозначно задаёт бойца, и колоду игрока можно передавать в бой как есть.
 */
function buildCard(character: CharacterDef, rarity: Rarity, tier: number): CardDef {
  const catalogCard: CatalogCard = catalogCardOf(character.id, rarity);
  const steps = character.kit(tier);
  return {
    id: catalogCard.id,
    characterId: character.id,
    name: catalogCard.name,
    rarity,
    ability: {
      cardId: catalogCard.id,
      name: catalogCard.name,
      rarity,
      cooldown: RARITY_COOLDOWN[rarity],
      steps,
      text: describeAbility(steps),
    },
  };
}

export const CARDS: CardDef[] = CHARACTERS.flatMap((character) =>
  RARITIES.map((rarity, tier) => buildCard(character, rarity, tier)),
);

export const CARD_BY_ID: Record<string, CardDef> = Object.fromEntries(CARDS.map((card) => [card.id, card]));

/** Карты персонажа по редкости: удобно для команды и тестов. */
export function cardOf(characterId: string, rarity: Rarity = "legendary"): CardDef {
  const card = CARDS.find((candidate) => candidate.characterId === characterId && candidate.rarity === rarity);
  if (!card) throw new Error(`Unknown card ${characterId}/${rarity}`);
  return card;
}

/** Количество карт ненулевого урона — показатель разнообразия способностей. */
export function abilityProfile(): { damage: number; control: number; support: number; mixed: number; total: number } {
  const hasDamage = (steps: Step[]): boolean =>
    steps.some((step) => step.t === "damage" || (step.t === "chance" && step.options.some(hasDamage)));
  const hasSupport = (steps: Step[]): boolean =>
    steps.some(
      (step) =>
        step.t === "heal" ||
        step.t === "shield" ||
        step.t === "cleanse" ||
        step.t === "dispel" ||
        (step.t === "effect" && EFFECTS[step.effect].kind === "buff") ||
        (step.t === "chance" && step.options.some(hasSupport)),
    );
  const hasControl = (steps: Step[]): boolean =>
    steps.some(
      (step) =>
        (step.t === "effect" && EFFECTS[step.effect].kind === "debuff") ||
        (step.t === "chance" && step.options.some(hasControl)),
    );
  let damage = 0;
  let control = 0;
  let support = 0;
  let mixed = 0;
  for (const card of CARDS) {
    const d = hasDamage(card.ability.steps);
    const s = hasSupport(card.ability.steps);
    const c = hasControl(card.ability.steps);
    if (d && !s && !c) damage += 1;
    else if (!d && (s || c)) support += 1;
    else mixed += 1;
    if (c) control += 1;
  }
  return { damage, control, support, mixed, total: CARDS.length };
}

/**
 * Проверка целостности конфигурации. Возвращает список проблем.
 */
export function validateConfig(): string[] {
  const problems: string[] = [];
  if (CHARACTERS.length !== 16) problems.push(`персонажей ${CHARACTERS.length}, ожидается 16`);
  if (CARDS.length !== 80) problems.push(`карт ${CARDS.length}, ожидается 80`);
  for (const character of CHARACTERS) {
    for (const rarity of RARITIES) {
      const card = CARDS.find((candidate) => candidate.characterId === character.id && candidate.rarity === rarity);
      if (!card) problems.push(`у ${character.id} нет карты ${rarity}`);
      else if (card.ability.steps.length === 0) problems.push(`пустая способность ${card.id}`);
    }
    // Четыре карты персонажа должны заметно отличаться, а не быть копиями.
    const texts = RARITIES.map((rarity) => describeAbility(cardOf(character.id, rarity).ability.steps));
    if (new Set(texts).size !== RARITIES.length) {
      problems.push(`у ${character.id} версии карт дублируют друг друга`);
    }
  }
  const ids = new Set(CHARACTERS.map((character) => character.id));
  if (ids.size !== CHARACTERS.length) problems.push("дублируются идентификаторы персонажей");
  if (RULES.teamSize !== 3) problems.push("команда должна быть 3 карты");
  const profile = abilityProfile();
  if (profile.damage === profile.total) problems.push("все способности наносят только урон");
  problems.push(...validateCatalogBinding());
  return problems;
}

/**
 * Сверка боевых карт с утверждённым каталогом 1.5.
 *
 * Проверяется, что каждая карта каталога имеет ровно одну боевую карту с тем же
 * id и названием, что перезарядка совпадает с каталогом и что характеристики
 * персонажа остаются в утверждённых диапазонах. Экономика и шансы выпадения
 * здесь не участвуют.
 */
export function validateCatalogBinding(): string[] {
  const problems: string[] = [];
  const catalogIds = new Set(CATALOG_CARDS.map((card) => card.id));
  const battleIds = new Set(CARDS.map((card) => card.id));
  if (battleIds.size !== CARDS.length) problems.push("дублируются идентификаторы боевых карт");
  for (const catalogCard of CATALOG_CARDS) {
    const battleCard = CARD_BY_ID[catalogCard.id];
    if (!battleCard) {
      problems.push(`карта каталога ${catalogCard.id} не участвует в бою`);
      continue;
    }
    if (battleCard.characterId !== catalogCard.characterId) {
      problems.push(`карта ${catalogCard.id}: персонаж ${battleCard.characterId} вместо ${catalogCard.characterId}`);
    }
    if (battleCard.rarity !== catalogCard.rarity) {
      problems.push(`карта ${catalogCard.id}: редкость ${battleCard.rarity} вместо ${catalogCard.rarity}`);
    }
    if (battleCard.name !== catalogCard.name) {
      problems.push(`карта ${catalogCard.id}: название «${battleCard.name}» вместо «${catalogCard.name}»`);
    }
  }
  for (const battleCard of CARDS) {
    if (!catalogIds.has(battleCard.id)) problems.push(`боевая карта ${battleCard.id} отсутствует в каталоге`);
  }
  for (const rarity of RARITIES) {
    const catalogCooldown = CATALOG_RARITY_COOLDOWN[rarity];
    if (catalogCooldown === undefined) {
      problems.push(`в каталоге нет редкости ${rarity}`);
    } else if (RARITY_COOLDOWN[rarity] !== catalogCooldown) {
      problems.push(`перезарядка ${rarity}: в бою ${RARITY_COOLDOWN[rarity]}, в каталоге ${catalogCooldown}`);
    }
  }
  for (const character of CHARACTERS) {
    if (character.hp < 700 || character.hp > 1300) problems.push(`${character.id}: HP вне диапазона 700–1300`);
    if (character.speed < 90 || character.speed > 140) problems.push(`${character.id}: скорость вне диапазона 90–140`);
    if (!catalogIds.size) problems.push("каталог карт пуст");
  }
  return problems;
}
