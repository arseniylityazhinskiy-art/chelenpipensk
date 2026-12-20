/**
 * Типы клиентской части боёв.
 *
 * Повторяют ровно то, что отдают маршруты `/api/battle/*` (см. `docs/battle-api.md`),
 * и намеренно не импортируют серверные модули (`lib/battle/service.ts` тянет pg).
 * Все расчёты остаются на сервере: клиент видит готовое состояние и отправляет
 * только намерение.
 */
import type { EffectId, Role } from "@/lib/battle/config";

export type BattleMode = "pve" | "pvp";

export type BattleStatus = "waiting" | "active" | "finished" | "abandoned" | "expired";

export type BattleActionKind = "basic" | "special";

export type BattleOutcomeKind = "win_a" | "win_b" | "draw";

export type BattleFighter = {
  uid: string;
  side: 0 | 1;
  cardId: string;
  characterId: string;
  name: string;
  role: Role;
  hp: number;
  maxHp: number;
  shield: number;
  alive: boolean;
  cooldown: number;
  effects: { id: EffectId; turns: number }[];
};

export type BattleTurn = {
  actorUid: string;
  side: 0 | 1;
  round: number;
  canSpecial: boolean;
  targets: string[];
  specialTargets: string[];
};

export type BattleSummary = {
  winner: BattleOutcomeKind;
  rounds: number;
  actions: number;
  endedBy: "wipe" | "cap";
  deaths: number;
  hpLeftPct: [number, number];
};

export type BattleLogHpChange = {
  uid: string;
  hpFrom: number;
  hpTo: number;
  shieldFrom: number;
  shieldTo: number;
};

export type BattleLogEffectChange = { uid: string; id: EffectId; added: boolean };

export type BattleLogEntry = {
  turnNo: number;
  round: number;
  side: 0 | 1;
  actorUid: string;
  actorName: string;
  action: BattleActionKind;
  targetUid: string | null;
  damage: BattleLogHpChange[];
  effects: BattleLogEffectChange[];
  deaths: string[];
};

export type BattleReward = { kind: "xp"; amount: number; xp: number };

export type BattlePlayer = { id: string; displayName: string };

export type BattleView = {
  id: string;
  mode: BattleMode;
  status: BattleStatus;
  catalogVersion: string;
  turnNo: number;
  you: { playerId: string; side: 0 | 1 };
  players: { a: BattlePlayer; b: BattlePlayer | null };
  round: number;
  actions: number;
  teams: { a: BattleFighter[]; b: BattleFighter[] };
  turn: BattleTurn | null;
  outcome: BattleOutcomeKind | null;
  summary: BattleSummary | null;
  reward: BattleReward | null;
  log: BattleLogEntry[];
  createdAt: string;
  expiresAt: string;
  finishedAt: string | null;
};

export type BattlePayload = { battle: BattleView; replayed?: boolean };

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
};

export type BattleStats = {
  xp: number;
  xpToday: number;
  dailyCap: number;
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

/** Карта колоды так, как её отдаёт `GET /api/game/deck` (лишние поля игнорируем). */
export type DeckCard = {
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
  isReady: boolean;
  cards: DeckCard[];
};
