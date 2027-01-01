/**
 * Типы боевой системы v1.1.
 *
 * Источник правил — Chelenpipensk_Combat_Spec_v1.1 и Game Design Freeze v0.1.
 * Ничего из боевой системы v3 здесь не используется: нет ролей, защиты-стата,
 * процентных эффектов, критов, брони и инициативы.
 */

export type Side = 0 | 1;

export type Rarity = "common" | "uncommon" | "rare" | "epic" | "legendary";

/** Допустимые типы целей (Combat Spec §13). */
export type TargetKind = "enemy" | "enemies" | "ally" | "allies" | "self";

/** Урон по одной цели или по всем живым противникам. */
export type DamageStep = {
  kind: "damage";
  value: number;
  target: "enemy" | "enemies";
};

/**
 * Шаги-эффекты. Значения плоские (не проценты):
 * горение 2, яд 1 за стак, регенерация +3, усиление/ослабление ±2, щит X, лечение X.
 */
export type EffectStep = {
  kind: "burn" | "poison" | "regen" | "atkup" | "spdup" | "weaken" | "slow" | "heal" | "shield";
  value: number;
  target: TargetKind;
};

export type Step = DamageStep | EffectStep;

export type AbilityData = {
  /** Категория из утверждённой матрицы (Урон, Защита, Бафф, Комбо, AoE, …). */
  category: string;
  /** Стоимость в ОД: 1 или 2. */
  cost: 1 | 2;
  /** Перезарядка в собственных ходах: 2, 3 или 4. */
  cooldown: number;
  steps: readonly Step[];
};

export type CardData = {
  id: string;
  characterId: string;
  characterName: string;
  name: string;
  rarity: Rarity;
  hp: number;
  atk: number;
  spd: number;
  ability: AbilityData;
};

/** Эффекты, которые висят на персонаже. Восемь утверждённых механик спецификации. */
export type EffectId = "burn" | "poison" | "regen" | "atkup" | "spdup" | "weaken" | "slow";

export type ActiveEffect = {
  id: EffectId;
  /** Для яда — число стаков (1–3), для остальных — величина эффекта. */
  value: number;
  /** Сколько собственных ходов цели эффект ещё действует. */
  turns: number;
  /** Эффект наложен в текущем ходу цели: первый декремент пропускается. */
  appliedOnOwnTurn: boolean;
};

export type FighterStats = {
  damageDealt: number;
  damageTaken: number;
  healing: number;
  shielding: number;
  kills: number;
  deaths: number;
};

export type FighterState = {
  uid: string;
  side: Side;
  cardId: string;
  name: string;
  characterName: string;
  maxHp: number;
  hp: number;
  shield: number;
  baseAtk: number;
  baseSpd: number;
  alive: boolean;
  /** Действие «Защита»: −30 % следующего попадания, затем снимается. */
  defending: boolean;
  effects: ActiveEffect[];
  /** Сколько собственных ходов персонаж уже начал (для КД). */
  turnsTaken: number;
  /** Номер собственного хода, с которого способность снова доступна. */
  cooldownReadyTurn: number;
  stats: FighterStats;
};

export type BattleLogEntry = {
  round: number;
  turn: number;
  type:
    | "round-start"
    | "turn-start"
    | "action"
    | "damage"
    | "heal"
    | "shield"
    | "effect"
    | "death"
    | "turn-end"
    | "battle-end";
  actor?: string;
  target?: string;
  amount?: number;
  effect?: EffectId;
  note?: string;
};

export type BattleStatus = "active" | "finished";

export type BattleState = {
  rules: import("./cards").RulesVersion;
  seed: string;
  /** Состояние генератора: хранится числом, чтобы бой можно было сохранить. */
  rngState: number;
  round: number;
  maxRounds: number;
  /** Порядок ходов текущего раунда (uid), зафиксирован на раунд. */
  order: string[];
  /** Индекс персонажа в порядке, который ходит сейчас. */
  orderIndex: number;
  fighters: Record<string, FighterState>;
  /** Кто сейчас ходит; null — ход завершён/бой закончен. */
  activeUid: string | null;
  /** Очки действия активного персонажа. */
  od: number;
  /** Способности, уже использованные в этом ходу (карта не может дважды за ход). */
  usedAbilities: string[];
  status: BattleStatus;
  winner: Side | "draw" | null;
  endedBy: "wipe" | "rounds" | null;
  /** Всего начатых ходов (для журнала и проверок). */
  turns: number;
  log: BattleLogEntry[];
};

export type BattleAction =
  | { kind: "attack"; target: string }
  | { kind: "ability"; target?: string; allyTarget?: string }
  | { kind: "defend" }
  | { kind: "pass" };

export type AvailableAbility = {
  cardId: string;
  cost: number;
  cooldown: number;
  category: string;
  ready: boolean;
  usable: boolean;
  /** Причина недоступности для интерфейса. */
  reason: string | null;
  /** Нужно ли выбирать цель (если есть одиночные шаги). */
  requiresTarget: boolean;
};

export type BattleSummary = {
  winner: Side | "draw" | null;
  rounds: number;
  endedBy: "wipe" | "rounds" | null;
  hpLeft: [number, number];
  deaths: number;
};
