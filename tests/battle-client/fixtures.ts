import type { BattleAbility, BattleFighter, BattleView } from "@/lib/battle-client/types";

/** Боец для тестов интерфейса: значения не важны, важна форма ответа API. */
export function ability(overrides: Partial<BattleAbility> = {}): BattleAbility {
  return {
    name: "Пламенный удар",
    category: "Урон",
    cost: 1,
    cooldown: 2,
    remaining: 0,
    ready: true,
    usable: true,
    reason: null,
    requiresTarget: true,
    ...overrides,
  };
}

export function fighter(uid: string, overrides: Partial<BattleFighter> = {}): BattleFighter {
  return {
    uid,
    side: uid.startsWith("0") ? 0 : 1,
    cardId: `C00${Number(uid.slice(-1)) + 1}`,
    characterId: "anton_mosalev",
    name: `Боец ${uid}`,
    rarity: "common",
    hp: 20,
    maxHp: 24,
    shield: 0,
    alive: true,
    defending: false,
    atk: 6,
    spd: 5,
    effects: [],
    ability: ability(),
    ...overrides,
  };
}

export function makeView(overrides: Partial<BattleView> = {}): BattleView {
  const base: BattleView = {
    id: "3b3e9a2f-0c1d-4a5e-8f7b-2a1c9d8e7f60",
    mode: "pve",
    status: "active",
    catalogVersion: "1.5",
    turnNo: 4,
    you: { playerId: "player-a", side: 0 },
    players: { a: { id: "player-a", displayName: "Игрок" }, b: null },
    round: 2,
    actions: 4,
    teams: {
      a: [fighter("0-0"), fighter("0-1"), fighter("0-2")],
      b: [fighter("1-0"), fighter("1-1"), fighter("1-2")],
    },
    turn: {
      actorUid: "0-0",
      side: 0,
      round: 2,
      od: 2,
      canAttack: true,
      ability: ability(),
      targets: { enemy: ["1-0", "1-1", "1-2"], ally: ["0-0", "0-1", "0-2"] },
    },
    outcome: null,
    summary: null,
    reward: null,
    log: [],
    createdAt: "2026-12-20T10:00:00.000Z",
    expiresAt: "2026-12-20T12:00:00.000Z",
    finishedAt: null,
  };

  return { ...base, ...overrides };
}

export function finishedView(overrides: Partial<BattleView> = {}): BattleView {
  return makeView({
    status: "finished",
    turn: null,
    outcome: "win_a",
    summary: { winner: "win_a", rounds: 7, actions: 41, endedBy: "wipe", deaths: 4, hpLeft: [10, 0] },
    reward: { kind: "xp", amount: 30, xp: 130 },
    finishedAt: "2026-12-20T11:30:00.000Z",
    ...overrides,
  });
}
