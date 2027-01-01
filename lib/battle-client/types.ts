/**
 * Типы клиентской части боёв v1.1.
 *
 * Повторяют ровно то, что отдают маршруты `/api/battle/*`, и намеренно не
 * импортируют серверные модули. Клиент не считает урон, ОД, КД и очередь —
 * всё это приходит с сервера готовым к показу.
 */

export type BattleMode = "pve" | "pvp";

export type BattleStatus = "waiting" | "active" | "finished" | "abandoned" | "expired";

export type BattleActionKind = "attack" | "ability" | "defend" | "pass";

export type BattleOutcomeKind = "win_a" | "win_b" | "draw";

export type EffectId = "burn" | "poison" | "regen" | "atkup" | "spdup" | "weaken" | "slow";

export type FighterEffect = { id: EffectId; value: number; turns: number };

/** Активная способность карты в бою: цена, КД и текущая готовность. */
export type BattleAbility = {
  name: string;
  category: string;
  cost: number;
  cooldown: number;
  /** Сколько собственных ходов осталось до готовности (0 — готова). */
  remaining: number;
  ready: boolean;
  /** Доступна ли прямо сейчас этому бойцу (с учётом ОД и очереди). */
  usable: boolean;
  reason: string | null;
  requiresTarget: boolean;
};

export type BattleFighter = {
  uid: string;
  side: 0 | 1;
  cardId: string;
  characterId: string;
  name: string;
  rarity: string;
  hp: number;
  maxHp: number;
  shield: number;
  alive: boolean;
  /** Стоит под действием «Защита» (−30 % следующего попадания). */
  defending: boolean;
  /** Текущие ATK и SPD с учётом эффектов. */
  atk: number;
  spd: number;
  effects: FighterEffect[];
  ability: BattleAbility;
};

export type BattleTurn = {
  actorUid: string;
  side: 0 | 1;
  round: number;
  /** Оставшиеся очки действия активного бойца. */
  od: number;
  canAttack: boolean;
  ability: BattleAbility;
  targets: { enemy: string[]; ally: string[] };
};

export type BattleSummary = {
  winner: BattleOutcomeKind | null;
  rounds: number;
  actions: number;
  endedBy: "wipe" | "rounds" | "timeout" | null;
  deaths: number;
  /** Суммарное HP живых бойцов каждой стороны. */
  hpLeft: [number, number];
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

export type BattleReward = { kind: "xp"; amount: number; xp: number; levelUp?: { level: number; packs: number } };

export type BattlePlayer = { id: string; displayName: string };

export type BattleView = {
  rules?: 1 | 2 | 3;
  isPrivate?: boolean;
  clock?: { deadline: number; serverNow: number; streak: [number, number] };
  id: string;
  mode: BattleMode;
  status: BattleStatus;
  catalogVersion: string;
  /** Номер последнего действия: клиент возвращает его при ходе. */
  turnNo: number;
  you: { playerId: string; side: 0 | 1 };
  players: { a: BattlePlayer; b: BattlePlayer | null };
  round: number;
  actions: number;
  teams: { a: BattleFighter[]; b: BattleFighter[] };
  turn: BattleTurn | null;
  outcome: BattleOutcomeKind | null;
  summary: BattleSummary | null;
  packReward?: number;
  reward: BattleReward | null;
  log: BattleLogEntry[];
  createdAt: string;
  expiresAt: string;
  finishedAt: string | null;
};

/** Public state immediately before one committed AI decision. Never sent on GET. */
export type ComputerStep = Pick<BattleView, "turnNo" | "round" | "actions" | "teams" | "log"> & {
  turn: BattleTurn;
  kind: BattleActionKind;
  targets: string[];
};

export type BattlePayload = { battle: BattleView; replayed?: boolean; computerSteps?: ComputerStep[] };

export type BattleHistoryEntry = {
  id: string;
  mode: BattleMode;
  status: BattleStatus;
  outcome: BattleOutcomeKind | null;
  side: 0 | 1;
  opponent: string | null;
  createdAt: string;
  finishedAt: string | null;
  summary: BattleSummary | null;
  packReward?: number;
};

export type BattleStats = {
  xp: number;
  xpToday: number;
  levelPacks?: number;
  battles: {
    total: number;
    wins: number;
    losses: number;
    draws: number;
    pve: number;
    pvp: number;
    unfinished: number;
  };
};

/** Намерение игрока. Проверку допустимости делает сервер. */
export type BattleIntent = {
  kind: BattleActionKind;
  target?: string;
  allyTarget?: string;
};

/** Карта колоды так, как её отдаёт `GET /api/game/deck` (лишние поля игнорируем). */
export type DeckCard = {
  quantity?: number;
  restRemaining?: number;
  id: string;
  name: string;
  characterId: string;
  characterName: string;
  rarity: string;
  rarityName: string;
};

export type DeckSnapshot = {
  count: number;
  minimumSize: number;
  maximumSize: number;
  isReady: boolean;
  cards: DeckCard[];
};
