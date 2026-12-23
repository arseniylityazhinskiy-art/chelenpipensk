/**
 * Экспериментальная боевая система «ЧленПипенск» v2 (идея — SWGoH).
 *
 * Файл содержит только данные и правила: характеристики 16 персонажей, базовые
 * атаки, 80 способностей карт, роли и константы. Движок — в engine.ts.
 * Рабочее приложение, каталог, API и старый симулятор не используются и не меняются.
 */
import catalog from "../../lib/catalog.json" with { type: "json" };

export type Role = "attacker" | "tank" | "support";
export type EffectKind = "buff" | "debuff";
export type EffectId =
  | "attackUp"
  | "defenseUp"
  | "speedUp"
  | "taunt"
  | "hot"
  | "retribution"
  | "attackDown"
  | "defenseDown"
  | "speedDown"
  | "stun"
  | "abilityBlock"
  | "healBlock"
  | "dot";

/** Цели шага способности. `bestAlly` — союзник, которому бафф полезнее всего. */
export type TargetKind = "self" | "bestAlly" | "lowestAlly" | "allAllies" | "enemy" | "allEnemies";

export type Step =
  | { t: "damage"; mult: number; hits: number; target: "enemy" | "allEnemies"; direct: boolean }
  | { t: "heal"; pct: number; target: "self" | "bestAlly" | "lowestAlly" | "allAllies" }
  | { t: "effect"; effect: EffectId; turns: number; target: TargetKind }
  | { t: "tm"; pct: number; target: TargetKind }
  | { t: "dispel"; kind: EffectKind; target: TargetKind }
  | { t: "chance"; options: Step[][] };

export type Ability = {
  cardId: string;
  name: string;
  rarity: string;
  cooldown: number;
  steps: Step[];
  text: string;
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
};

export type RoleInfo = { name: string; passive: string; description: string };

/** Числа правил собраны в одном месте, чтобы их можно было быстро прогонять заново. */
export const RULES = {
  /** Шкала хода: карта действует, когда набирает 1000 единиц. */
  turnMeterScale: 1000,
  /** Константа смягчения урона защитой: урон × K / (K + защита). */
  armorConstant: 285,
  critChance: 0.15,
  critMultiplier: 1.5,
  /** Пассивка атакующего: порог и бонус урона по почти добитой цели. */
  executeThreshold: 0.3,
  executeBonus: 0.3,
  /** Периодические эффекты: доля максимального HP за свой ход. */
  /** Ответный удар защитника: доля атаки. */
  retributionMult: 0.65,
  dotPercent: 0.04,
  hotPercent: 0.06,
  /** Пассивка поддержки: передача шкалы хода самому раненому союзнику. */
  supportTurnMeterGift: 0.12,
  /** Пассивка защитника: провокация в начале боя, в своих ходах. */
  /** Пассивка защитника: союзники получают меньше урона, пока он жив. */
  tankCoverMitigation: 0.06,
  /** Прикрытие защищает и его самого. */
  tankCoverSelf: false,
  /** Предел боя: суммарные действия обеих сторон. */
  maxActions: 50,
  /** «Натиск»: с этого действия урон растёт, чтобы защитные циклы не тянулись до лимита. */
  escalationStartAction: 24,
  escalationStepActions: 5,
  escalationBonusPerStep: 0.35,
  /** Оценка длительности для отчёта: секунд на одно действие. */
  secondsPerAction: 6,
  /** Порог «застоя»: столько действий подряд без изменения HP считаем защитным циклом. */
  stallActions: 12,
  /** Быстрая смерть: карта погибает раньше этого действия. */
  burstAction: 10,
} as const;

/** Перезарядка способности зависит от редкости карты (в собственных ходах карты). */
export const RARITY_COOLDOWN: Record<string, number> = {
  common: 2,
  uncommon: 2,
  rare: 3,
  epic: 3,
  legendary: 4,
};

export const EFFECTS: Record<EffectId, { kind: EffectKind; name: string; atk?: number; def?: number; spd?: number; description: string }> = {
  attackUp: { kind: "buff", name: "Атака ↑", atk: 1.35, description: "+35% атаки." },
  defenseUp: { kind: "buff", name: "Защита ↑", def: 1.5, description: "+50% защиты." },
  speedUp: { kind: "buff", name: "Скорость ↑", spd: 1.25, description: "+25% скорости." },
  taunt: { kind: "buff", name: "Провокация", description: "Противники обязаны бить эту карту одиночными атаками и способностями." },
  hot: { kind: "buff", name: "Регенерация", description: "Лечит 6% максимального HP в начале своего хода." },
  retribution: { kind: "buff", name: "Ответный удар", description: "После одиночной атаки по этой карте отвечает ударом на 60% атаки." },
  attackDown: { kind: "debuff", name: "Атака ↓", atk: 0.75, description: "−25% атаки." },
  defenseDown: { kind: "debuff", name: "Защита ↓", def: 0.7, description: "−30% защиты." },
  speedDown: { kind: "debuff", name: "Скорость ↓", spd: 0.8, description: "−20% скорости." },
  stun: { kind: "debuff", name: "Оглушение", description: "Пропускает свой следующий ход; шкала хода обнуляется." },
  abilityBlock: { kind: "debuff", name: "Блок способностей", description: "Не может применять способность карты, только базовую атаку." },
  healBlock: { kind: "debuff", name: "Блок лечения", description: "Не получает лечения." },
  dot: { kind: "debuff", name: "Кровотечение", description: "Получает 4% максимального HP в начале своего хода." },
};

export const ROLES: Record<Role, RoleInfo> = {
  attacker: {
    name: "Атакующий",
    passive: "Казнь",
    description: "Наносит +30% урона по картам с HP не выше 30%.",
  },
  tank: {
    name: "Защитник",
    passive: "Прикрытие",
    description: "Пока защитник жив, вся команда получает на 6% меньше урона от одиночных атак. Провокацию дают отдельные способности, и она влияет только на базовые атаки.",
  },
  support: {
    name: "Поддержка",
    passive: "Наставление",
    description: "В начале своего хода даёт +12% шкалы хода самому раненому союзнику.",
  },
};

/* ------------------------------------------------------------------ */
/* Конструкторы шагов: так таблица из 80 способностей остаётся читаемой */
/* ------------------------------------------------------------------ */

const hit = (mult: number, opts: { hits?: number; target?: "enemy" | "allEnemies"; direct?: boolean } = {}): Step => ({
  t: "damage",
  mult,
  hits: opts.hits ?? 1,
  target: opts.target ?? "enemy",
  direct: opts.direct ?? false,
});
const aoe = (mult: number, direct = false): Step => hit(mult, { target: "allEnemies", direct });
const heal = (pct: number, target: "self" | "bestAlly" | "lowestAlly" | "allAllies" = "lowestAlly"): Step => ({ t: "heal", pct, target });
const buff = (effect: EffectId, turns: number, target: TargetKind = "self"): Step => ({ t: "effect", effect, turns, target });
const tmUp = (pct: number, target: TargetKind = "self"): Step => ({ t: "tm", pct, target });
const strip = (kind: EffectKind = "buff", target: TargetKind = "enemy"): Step => ({ t: "dispel", kind, target });
const roll = (...options: Step[][]): Step => ({ t: "chance", options });
const basic = (name: string, mult: number, ...extra: Step[]): { basicName: string; basicSteps: Step[] } => ({
  basicName: name,
  basicSteps: [hit(mult), ...extra],
});

/* ------------------------------------------------------------------ */
/* 16 персонажей: роль, характеристики, базовая атака                  */
/* ------------------------------------------------------------------ */

export const CHARACTERS: CharacterDef[] = [
  { id: "sergey_feoktistov", name: "Сергей Феоктистов", role: "support", hp: 1048, attack: 138, defense: 65, speed: 121, ...basic("Реплика в чат", 1.0) },
  { id: "nikita_yudaev", name: "Никита Юдаев", role: "support", hp: 1043, attack: 138, defense: 65, speed: 119, ...basic("Стафло под рукой", 0.95, tmUp(5, "lowestAlly")) },
  { id: "gleb_kozlenko", name: "Глеб Козленко", role: "attacker", hp: 1001, attack: 141, defense: 55, speed: 124, ...basic("Нашёл дешевле", 1.1) },
  { id: "danila_polushin", name: "Данила Полушин", role: "tank", hp: 1238, attack: 127, defense: 90, speed: 116, ...basic("Таран", 1.05) },
  { id: "pavel_ilyin", name: "Павел Ильин", role: "support", hp: 1043, attack: 133, defense: 60, speed: 120, ...basic("Ставка", 1.0) },
  { id: "anatoly_losev", name: "Анатолий Лосев", role: "attacker", hp: 1030, attack: 137, defense: 55, speed: 125, ...basic("Бита", 1.1) },
  { id: "anton_mosalev", name: "Антон Мосалев", role: "attacker", hp: 989, attack: 145, defense: 50, speed: 125, ...basic("Панч", 1.0, buff("dot", 1, "enemy")) },
  { id: "timur_golubenkov", name: "Тимур Голубёнков", role: "attacker", hp: 977, attack: 149, defense: 50, speed: 127, ...basic("Рефлекс", 1.05) },
  { id: "nikita_bogadov", name: "Никита Богадов (Бага)", role: "support", hp: 1072, attack: 129, defense: 70, speed: 118, ...basic("Напиток", 0.95, heal(0.05, "self")) },
  { id: "sergey_ilyukhin", name: "Сергей Ильюхин", role: "support", hp: 1061, attack: 133, defense: 65, speed: 122, ...basic("Водички", 0.95, tmUp(5, "self")) },
  { id: "anatoly_bragin", name: "Анатолий Брагин", role: "tank", hp: 1233, attack: 125, defense: 80, speed: 118, ...basic("По одной", 1.0) },
  { id: "maxim_sapozhnikov", name: "Максим Сапожников", role: "support", hp: 1072, attack: 133, defense: 70, speed: 119, ...basic("Приказ", 0.95, tmUp(5, "lowestAlly")) },
  { id: "mikhail_sokolov", name: "Михаил Соколов", role: "tank", hp: 1227, attack: 128, defense: 85, speed: 117, ...basic("Патч", 1.0, buff("defenseUp", 1, "self")) },
  { id: "vanya_dyba", name: "Ваня Дыба", role: "attacker", hp: 1001, attack: 137, defense: 55, speed: 125, ...basic("Импров", 1.05) },
  { id: "arseniy_lityazhinsky", name: "Арсений Литяжинский", role: "attacker", hp: 1019, attack: 133, defense: 55, speed: 123, ...basic("Питч", 1.05) },
  { id: "vitaly_yudkin", name: "Виталий Юдкин (Депутат)", role: "tank", hp: 1215, attack: 128, defense: 85, speed: 119, ...basic("Слово", 1.0, tmUp(5, "self")) },
];

/* ------------------------------------------------------------------ */
/* 80 способностей: по одной на карту каталога                         */
/* ------------------------------------------------------------------ */

type AbilitySpec = { steps: Step[]; text: string };

export const ABILITY_SPECS: Record<string, AbilitySpec> = {
  // Сергей Феоктистов — поддержка: удар и защита
  C001: { steps: [hit(1.1), buff("defenseUp", 2, "self")], text: "Удар 110% атаки; себе +50% защиты на 2 хода." },
  C002: { steps: [hit(1.2), buff("attackDown", 2, "enemy")], text: "Удар 120% атаки; цели −25% атаки на 2 хода." },
  C003: { steps: [hit(1.05), buff("speedUp", 2, "bestAlly"), buff("attackUp", 2, "bestAlly")], text: "Удар 105% атаки; союзнику +25% скорости и +35% атаки на 2 хода." },
  C004: { steps: [hit(0.9), buff("defenseUp", 2, "allAllies"), heal(0.1, "lowestAlly")], text: "Всем союзникам +50% защиты на 2 хода и 10% HP самому раненому." },
  C005: { steps: [hit(0.9, { hits: 2 }), buff("attackDown", 2, "enemy")], text: "Два удара по 90% атаки; цели −25% атаки на 2 хода." },

  // Никита Юдаев — поддержка: командная защита
  C006: { steps: [hit(1.1), buff("defenseUp", 2, "self")], text: "Удар 110% атаки; себе +50% защиты на 2 хода." },
  C007: { steps: [hit(1.2), buff("speedDown", 2, "enemy")], text: "Удар 120% атаки; цели −20% скорости на 2 хода." },
  C008: { steps: [hit(1.15), buff("attackUp", 2, "bestAlly"), buff("defenseUp", 2, "bestAlly")], text: "Удар 115% атаки; союзнику +35% атаки и +50% защиты на 2 хода." },
  C009: { steps: [buff("defenseUp", 2, "allAllies"), heal(0.1, "lowestAlly"), hit(0.9)], text: "Всем союзникам +50% защиты на 2 хода, 10% HP союзнику и удар 90% атаки." },
  C010: { steps: [hit(1.2), heal(0.15, "lowestAlly"), buff("defenseUp", 2, "allAllies")], text: "Удар 120% атаки, 15% HP союзнику и +50% защиты всем союзникам на 2 хода." },

  // Глеб Козленко — атакующий: пробитие защиты
  C011: { steps: [hit(1.1), buff("attackUp", 2, "self")], text: "Удар 110% атаки; себе +35% атаки на 2 хода." },
  C012: { steps: [hit(1.3), buff("defenseDown", 2, "enemy")], text: "Удар 130% атаки; цели −30% защиты на 2 хода." },
  C013: { steps: [hit(1.15), buff("attackUp", 2, "bestAlly"), buff("speedUp", 2, "bestAlly")], text: "Удар 115% атаки; союзнику +35% атаки и +25% скорости на 2 хода." },
  C014: { steps: [hit(1.5, { direct: true }), heal(0.1, "self")], text: "Прямой урон 150% атаки; себе 10% HP." },
  C015: { steps: [hit(1.4), buff("attackUp", 3, "self"), buff("defenseDown", 3, "enemy")], text: "Удар 140% атаки; себе +35% атаки, цели −30% защиты на 3 хода." },

  // Данила Полушин — защитник
  C016: { steps: [hit(1.15), buff("defenseUp", 2, "self")], text: "Удар 115% атаки; себе +50% защиты на 2 хода." },
  C017: { steps: [hit(1.4)], text: "Удар 140% атаки, уменьшается защитой цели." },
  C018: { steps: [hit(1.5, { direct: true })], text: "Прямой урон 150% атаки." },
  C019: { steps: [hit(1.0), buff("taunt", 1, "self"), buff("retribution", 1, "self"), buff("defenseUp", 2, "self")], text: "Удар 100% атаки; провокация и ответный удар на 1 ход, +50% защиты на 2 хода." },
  C020: { steps: [hit(1.2), heal(0.2, "lowestAlly"), buff("defenseUp", 2, "self")], text: "Удар 120% атаки, 20% HP союзнику и +50% защиты себе на 2 хода." },

  // Павел Ильин — поддержка со случайными исходами
  C021: { steps: [hit(1.1), buff("defenseUp", 2, "self")], text: "Удар 110% атаки; себе +50% защиты на 2 хода." },
  C022: { steps: [hit(1.0), roll([buff("attackUp", 2, "self")], [buff("defenseUp", 2, "self")])], text: "Удар 100% атаки; 50/50: себе +35% атаки или +50% защиты на 2 хода." },
  C023: { steps: [hit(1.1), heal(0.2, "lowestAlly")], text: "Удар 110% атаки и 18% HP самому раненому союзнику." },
  C024: { steps: [roll([hit(1.5, { direct: true })], [heal(0.25, "lowestAlly"), buff("defenseUp", 2, "self")])], text: "50/50: прямой урон 150% атаки или 25% HP союзнику и +50% защиты себе." },
  C025: { steps: [roll([hit(0.7, { direct: true })], [heal(0.07, "lowestAlly")]), roll([hit(0.7, { direct: true })], [heal(0.07, "lowestAlly")]), roll([hit(0.7, { direct: true })], [heal(0.07, "lowestAlly")])], text: "Три независимых 50/50: 70% прямого урона или лечение 7% HP." },

  // Анатолий Лосев — атакующий
  C026: { steps: [hit(1.15), buff("attackUp", 2, "self")], text: "Удар 115% атаки; себе +35% атаки на 2 хода." },
  C027: { steps: [hit(1.2), buff("speedDown", 2, "enemy")], text: "Удар 120% атаки; цели −20% скорости на 2 хода." },
  C028: { steps: [hit(0.85, { hits: 2 })], text: "Два удара по 85% атаки с отдельными критами." },
  C029: { steps: [hit(1.3), buff("defenseUp", 2, "self"), heal(0.12, "self")], text: "Удар 130% атаки, 12% HP и +50% защиты себе на 2 хода." },
  C030: { steps: [hit(1.5, { direct: true }), buff("defenseUp", 2, "self")], text: "Прямой урон 150% атаки и +50% защиты себе на 2 хода." },

  // Антон Мосалев — атакующий: кровотечения и контроль
  C031: { steps: [hit(1.15), buff("attackDown", 2, "enemy")], text: "Удар 115% атаки; цели −25% атаки на 2 хода." },
  C032: { steps: [hit(1.4, { direct: true })], text: "Прямой урон 140% атаки." },
  C033: { steps: [hit(1.3), buff("attackDown", 2, "enemy"), buff("speedDown", 2, "enemy")], text: "Удар 130% атаки; цели −25% атаки и −20% скорости на 2 хода." },
  C034: { steps: [hit(1.3, { direct: true }), buff("speedDown", 2, "enemy"), buff("healBlock", 2, "enemy")], text: "Прямой урон 130% атаки; цели −20% скорости и блок лечения на 2 хода." },
  C035: { steps: [hit(0.65, { hits: 3 }), buff("dot", 2, "enemy")], text: "Три удара по 65% атаки; цели кровотечение на 2 хода." },

  // Тимур Голубёнков — атакующий: скорость
  C036: { steps: [hit(1.1), buff("speedUp", 2, "self")], text: "Удар 110% атаки; себе +25% скорости на 2 хода." },
  C037: { steps: [hit(1.15), buff("attackUp", 2, "self")], text: "Удар 115% атаки; себе +35% атаки на 2 хода." },
  C038: { steps: [hit(1.3), buff("attackUp", 2, "self"), buff("defenseUp", 2, "self")], text: "Удар 130% атаки; себе +35% атаки и +50% защиты на 2 хода." },
  C039: { steps: [hit(0.9, { hits: 2 })], text: "Два удара по 90% атаки." },
  C040: { steps: [hit(1.6, { direct: true })], text: "Прямой урон 160% атаки; крит невозможен." },

  // Никита Богадов (Бага) — поддержка: лечение
  C041: { steps: [heal(0.2, "lowestAlly"), hit(1.0)], text: "Лечение 15% HP союзнику и удар 100% атаки." },
  C042: { steps: [hit(1.1), buff("defenseUp", 2, "bestAlly"), buff("attackUp", 2, "bestAlly")], text: "Удар 110% атаки; союзнику +50% защиты и +35% атаки на 2 хода." },
  C043: { steps: [buff("attackUp", 2, "allAllies"), heal(0.1, "lowestAlly"), hit(0.9)], text: "Всем союзникам +35% атаки на 2 хода, 10% HP союзнику и удар 90% атаки." },
  C044: { steps: [hit(1.3), buff("defenseUp", 2, "self")], text: "Удар 130% атаки; себе +50% защиты на 2 хода." },
  C045: { steps: [hit(1.2), heal(0.15, "lowestAlly"), buff("attackUp", 2, "allAllies")], text: "Удар 120% атаки, 12% HP союзнику и +35% атаки всем союзникам на 2 хода." },

  // Сергей Ильюхин — поддержка: скорость
  C046: { steps: [heal(0.2, "lowestAlly"), hit(1.0)], text: "Лечение 15% HP союзнику и удар 100% атаки." },
  C047: { steps: [hit(1.1), buff("defenseUp", 2, "self")], text: "Удар 110% атаки; себе +50% защиты на 2 хода." },
  C048: { steps: [hit(1.1), buff("speedUp", 3, "bestAlly")], text: "Удар 110% атаки; союзнику +25% скорости на 3 хода." },
  C049: { steps: [hit(1.2), buff("attackDown", 2, "enemy"), buff("abilityBlock", 2, "enemy")], text: "Удар 120% атаки; цели −25% атаки и блок способностей на 2 хода." },
  C050: { steps: [heal(0.22, "lowestAlly"), buff("defenseUp", 2, "allAllies"), buff("speedUp", 2, "self"), hit(0.9)], text: "Лечение 20% HP, +50% защиты всем союзникам, +25% скорости себе и удар 90% атаки." },

  // Анатолий Брагин — защитник
  C051: { steps: [hit(1.15), buff("attackUp", 2, "self")], text: "Удар 115% атаки; себе +35% атаки на 2 хода." },
  C052: { steps: [hit(1.0), buff("taunt", 1, "self"), buff("retribution", 1, "self"), buff("defenseUp", 2, "self")], text: "Удар 100% атаки; провокация и ответный удар на 1 ход, +50% защиты на 2 хода." },
  C053: { steps: [hit(1.2), heal(0.15, "self"), buff("attackUp", 2, "self")], text: "Удар 120% атаки, 15% HP и +35% атаки себе на 2 хода." },
  C054: { steps: [hit(1.0), buff("defenseUp", 2, "self"), buff("hot", 2, "self")], text: "Удар 100% атаки; +50% защиты и регенерация 6% HP на 2 хода." },
  C055: { steps: [hit(0.9), heal(0.15, "lowestAlly"), buff("attackUp", 2, "allAllies"), buff("defenseUp", 2, "allAllies")], text: "Удар 90% атаки, 15% HP союзнику, +35% атаки и +50% защиты всем союзникам на 2 хода." },

  // Максим Сапожников — поддержка: командные приказы
  C056: { steps: [hit(1.1), buff("defenseUp", 2, "self")], text: "Удар 110% атаки; себе +50% защиты на 2 хода." },
  C057: { steps: [hit(1.2), buff("abilityBlock", 2, "enemy"), buff("attackDown", 2, "enemy")], text: "Удар 120% атаки; цели блок способностей и −25% атаки на 2 хода." },
  C058: { steps: [hit(0.9), buff("defenseUp", 2, "allAllies")], text: "Удар 90% атаки; всем союзникам +50% защиты на 2 хода." },
  C059: { steps: [hit(1.4, { direct: true }), buff("defenseUp", 2, "self")], text: "Прямой урон 140% атаки и +50% защиты себе на 2 хода." },
  C060: { steps: [hit(1.0), buff("attackUp", 2, "allAllies"), buff("defenseUp", 2, "allAllies"), heal(0.15, "self")], text: "Удар 100% атаки, +35% атаки и +50% защиты всем союзникам на 2 хода, 15% HP себе." },

  // Михаил Соколов — защитник: техподдержка
  C061: { steps: [heal(0.15, "self"), hit(1.0)], text: "Лечение 15% HP себе и удар 100% атаки." },
  C062: { steps: [hit(1.1), buff("defenseUp", 2, "self"), buff("speedUp", 2, "self")], text: "Удар 110% атаки; себе +50% защиты и +25% скорости на 2 хода." },
  C063: { steps: [hit(1.2), buff("defenseUp", 2, "self"), buff("attackDown", 2, "enemy")], text: "Удар 120% атаки; себе +50% защиты, цели −25% атаки на 2 хода." },
  C064: { steps: [hit(1.2), buff("defenseUp", 2, "self"), heal(0.12, "self")], text: "Удар 120% атаки, 12% HP и +50% защиты себе на 2 хода." },
  C065: { steps: [hit(1.0), buff("defenseUp", 3, "self"), buff("attackDown", 2, "enemy"), heal(0.15, "self")], text: "Удар 100% атаки, +50% защиты себе на 3 хода, −25% атаки цели, 15% HP себе." },

  // Ваня Дыба — атакующий: импровизация
  C066: { steps: [hit(1.1), buff("speedUp", 2, "self")], text: "Удар 110% атаки; себе +25% скорости на 2 хода." },
  C067: { steps: [hit(1.2), buff("attackDown", 2, "enemy")], text: "Удар 120% атаки; цели −25% атаки на 2 хода." },
  C068: { steps: [hit(1.25), buff("speedUp", 2, "self"), buff("attackUp", 2, "self")], text: "Удар 125% атаки; себе +25% скорости и +35% атаки на 2 хода." },
  C069: { steps: [roll([hit(1.4, { direct: true })], [hit(1.0), heal(0.2, "self")], [hit(1.0), buff("attackUp", 2, "self"), buff("defenseUp", 2, "self")])], text: "1/3: прямой урон 140% атаки, или удар 100% и 20% HP себе, или удар 100% и +35% атаки с +50% защиты на 2 хода." },
  C070: { steps: [hit(1.3), heal(0.12, "self"), buff("speedUp", 2, "self")], text: "Удар 130% атаки, 12% HP и +25% скорости себе на 2 хода." },

  // Арсений Литяжинский — атакующий: командные усиления
  C071: { steps: [hit(1.15), buff("attackDown", 2, "enemy")], text: "Удар 115% атаки; цели −25% атаки на 2 хода." },
  C072: { steps: [hit(1.15), buff("attackUp", 2, "bestAlly"), buff("defenseUp", 2, "bestAlly")], text: "Удар 115% атаки; союзнику +35% атаки и +50% защиты на 2 хода." },
  C073: { steps: [hit(1.4, { direct: true }), heal(0.12, "self")], text: "Прямой урон 140% атаки и 12% HP себе." },
  C074: { steps: [hit(1.1), buff("attackUp", 2, "allAllies")], text: "Удар 110% атаки; всем союзникам +35% атаки на 2 хода." },
  C075: { steps: [hit(1.5, { direct: true }), heal(0.15, "self"), buff("attackUp", 2, "self")], text: "Прямой урон 150% атаки, 15% HP и +35% атаки себе на 2 хода." },

  // Виталий Юдкин (Депутат) — защитник: контроль
  C076: { steps: [hit(1.15), buff("attackDown", 2, "enemy")], text: "Удар 115% атаки; цели −25% атаки на 2 хода." },
  C077: { steps: [hit(1.1), buff("defenseUp", 2, "self"), buff("speedUp", 2, "self")], text: "Удар 110% атаки; себе +50% защиты и +25% скорости на 2 хода." },
  C078: { steps: [strip("buff", "enemy"), hit(1.3), buff("attackDown", 2, "enemy")], text: "Снимает усиления с цели, наносит 130% атаки и −25% атаки на 2 хода." },
  C079: { steps: [hit(1.6, { direct: true })], text: "Прямой урон 160% атаки." },
  C080: { steps: [hit(1.0), buff("stun", 1, "enemy"), buff("attackDown", 2, "enemy"), buff("speedDown", 2, "enemy"), heal(0.15, "self")], text: "Удар 100% атаки, оглушение цели, −25% атаки и −20% скорости на 2 хода, 15% HP себе." },
};

/* ------------------------------------------------------------------ */
/* Сборка карт и проверки                                             */
/* ------------------------------------------------------------------ */

export type CardDef = {
  id: string;
  characterId: string;
  characterName: string;
  name: string;
  rarity: string;
  ability: Ability;
};

export const CHARACTER_BY_ID: Record<string, CharacterDef> = Object.fromEntries(CHARACTERS.map((character) => [character.id, character]));

export const CARDS: CardDef[] = catalog.cards.map((card) => {
  const spec = ABILITY_SPECS[card.id];
  const cooldown = RARITY_COOLDOWN[card.rarity];
  if (!spec || cooldown === undefined) throw new Error(`No v2 ability for ${card.id}`);
  return {
    id: card.id,
    characterId: card.characterId,
    characterName: card.characterName,
    name: card.name,
    rarity: card.rarity,
    ability: { cardId: card.id, name: card.name, rarity: card.rarity, cooldown, steps: spec.steps, text: spec.text },
  };
});

export const CARD_BY_ID: Record<string, CardDef> = Object.fromEntries(CARDS.map((card) => [card.id, card]));

/** Проверка целостности: 16 персонажей, 80 карт, полное покрытие каталога. */
export function validateConfig(): string[] {
  const errors: string[] = [];
  if (CHARACTERS.length !== 16) errors.push(`Ожидалось 16 персонажей, получено ${CHARACTERS.length}`);
  if (CARDS.length !== 80) errors.push(`Ожидалось 80 карт, получено ${CARDS.length}`);
  for (const character of CHARACTERS) {
    const cards = CARDS.filter((card) => card.characterId === character.id);
    if (cards.length !== 5) errors.push(`${character.id}: ${cards.length} карт вместо 5`);
    if (character.hp < 700 || character.hp > 1300) errors.push(`${character.id}: HP вне диапазона 700–1300`);
    if (character.speed < 90 || character.speed > 140) errors.push(`${character.id}: скорость вне диапазона 90–140`);
  }
  for (const card of catalog.cards) {
    if (!ABILITY_SPECS[card.id]) errors.push(`Нет способности v2 для карты ${card.id}`);
  }
  for (const id of Object.keys(ABILITY_SPECS)) {
    if (!catalog.cards.some((card) => card.id === id)) errors.push(`Способность ${id} не соответствует карте каталога`);
  }
  const roles = new Set(CHARACTERS.map((character) => character.role));
  if (roles.size !== 3) errors.push(`Ожидалось 3 роли, получено ${roles.size}`);
  return errors;
}

/** Соответствие карт каталога и способностей v2 — для аудита «контент не потерян». */
export function abilityCoverage(): { characters: number; cards: number; abilities: number } {
  return { characters: CHARACTERS.length, cards: CARDS.length, abilities: Object.keys(ABILITY_SPECS).length };
}
