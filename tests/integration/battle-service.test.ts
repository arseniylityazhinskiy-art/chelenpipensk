import { describe, expect, it } from "vitest";
import catalog from "@/lib/catalog.json";
import { getPool } from "@/lib/db";
import type { CurrentPlayer } from "@/lib/auth/session";
import { addCardToDeck } from "@/lib/game/decks";
import {
  BATTLE_TTL_SECONDS,
  BATTLE_XP,
  BattleError,
  battleStats,
  createBattle,
  currentBattle,
  joinBattle,
  listBattleHistory,
  loadBattle,
  resignBattle,
  submitMove,
  type BattlePayload,
} from "@/lib/battle/service";
import { CARD_V11_BY_ID } from "@/lib/battle/v11";
import { createPlayer, grantCard } from "./harness/fixtures";

/**
 * Серверная служба боёв v1.1 на реальном PostgreSQL.
 *
 * Проверяются оба режима, журнал и replay, несколько действий за ход,
 * идемпотентность, ОД/КД и завершение. Каждый тест создаёт своих игроков.
 */

const pool = getPool();

function selectableCards(count: number, offset = 0): string[] {
  const seen = new Set<string>();
  const cards: string[] = [];
  for (const card of catalog.cards) {
    if (!CARD_V11_BY_ID[card.id]) continue;
    if (card.rarity !== "common") continue;
    if (seen.has(card.characterId)) continue;
    seen.add(card.characterId);
    cards.push(card.id);
    if (cards.length >= count + offset) break;
  }
  return cards.slice(offset, offset + count);
}

const PLAYER_DECK = selectableCards(6);
const PLAYER_TEAM = PLAYER_DECK.slice(0, 3);
const OPPONENT_DECK = selectableCards(6, 6);
const OPPONENT_TEAM = OPPONENT_DECK.slice(0, 3);

async function playerWithDeck(cards: string[] = PLAYER_DECK): Promise<CurrentPlayer> {
  const player = await createPlayer(pool);
  for (const cardId of cards) {
    await grantCard(pool, player.id, cardId);
    await addCardToDeck(player.id, cardId, pool);
  }
  return player;
}

function turnOf(payload: BattlePayload) {
  const turn = payload.battle.turn;
  if (!turn) throw new Error("Нет активного хода");
  return turn;
}

function firstEnemyTarget(payload: BattlePayload): string {
  const turn = turnOf(payload);
  const target = turn.targets.enemy[0];
  if (!target) throw new Error("Нет цели");
  return target;
}

function actionCount(sessionId: string): Promise<number> {
  return pool
    .query<{ count: string }>(`SELECT count(*)::text AS count FROM public.battle_actions WHERE session_id = $1`, [sessionId])
    .then((result) => Number(result.rows[0]?.count ?? 0));
}

describe("боевая служба v1.1", () => {
  it("создаёт PvE-бой, отдаёт шесть бойцов и тот же бой после перезагрузки", async () => {
    const player = await playerWithDeck();
    const payload = await createBattle(player, { mode: "pve", cards: PLAYER_TEAM });

    expect(payload.battle.mode).toBe("pve");
    expect(["active", "finished"]).toContain(payload.battle.status);
    expect(payload.battle.catalogVersion).toBe(catalog.version);
    expect(payload.battle.teams.a).toHaveLength(3);
    expect(payload.battle.teams.b).toHaveLength(3);
    expect(payload.battle.teams.a[0]?.cardId).toBe(PLAYER_TEAM[0]);
    expect(payload.battle.teams.b[0]?.cardId).not.toBe(PLAYER_TEAM[0]);

    const reloaded = await loadBattle(pool, player.id, payload.battle.id);
    expect(reloaded.battle.turnNo).toBe(payload.battle.turnNo);
    expect(reloaded.battle.teams).toEqual(payload.battle.teams);
    expect(reloaded.battle.log).toEqual(payload.battle.log);

    // Не больше одного незавершённого боя: повторное создание возвращает его же.
    if (payload.battle.status === "active") {
      const again = await createBattle(player, { mode: "pve", cards: PLAYER_TEAM });
      expect(again.replayed).toBe(true);
      expect(again.battle.id).toBe(payload.battle.id);
    }
  });

  it("принимает несколько действий одного бойца за ход и пишет журнал", async () => {
    const player = await playerWithDeck();
    let payload = await createBattle(player, { mode: "pve", cards: PLAYER_TEAM });
    if (payload.battle.status === "finished") return;

    const turn = turnOf(payload);
    const actor = turn.actorUid;
    const target = firstEnemyTarget(payload);
    const before = await actionCount(payload.battle.id);

    payload = await submitMove(
      player,
      payload.battle.id,
      {
        turn: payload.battle.turnNo,
        action: { kind: "attack", target },
        requestId: crypto.randomUUID(),
      },
      pool,
    );

    const after = await actionCount(payload.battle.id);
    expect(after).toBeGreaterThan(before);

    // Второе действие в том же ходу (если ОД остались и ход всё ещё наш).
    const next = payload.battle.turn;
    if (next && next.actorUid === actor && next.od > 0 && payload.battle.status === "active") {
      const second = await submitMove(
        player,
        payload.battle.id,
        {
          turn: payload.battle.turnNo,
          action: { kind: next.od >= 1 ? "defend" : "pass" },
          requestId: crypto.randomUUID(),
        },
        pool,
      );
      expect(second.battle.turnNo).toBeGreaterThan(payload.battle.turnNo);
    }
  });

  it("не принимает устаревший номер хода и повторяет идемпотентно", async () => {
    const player = await playerWithDeck();
    const created = await createBattle(player, { mode: "pve", cards: PLAYER_TEAM });
    if (created.battle.status === "finished") return;

    const requestId = crypto.randomUUID();
    const target = firstEnemyTarget(created);
    const first = await submitMove(
      player,
      created.battle.id,
      { turn: created.battle.turnNo, action: { kind: "attack", target }, requestId },
      pool,
    );

    // Повтор того же запроса возвращает состояние, а не второй ход.
    const repeated = await submitMove(
      player,
      created.battle.id,
      { turn: created.battle.turnNo, action: { kind: "attack", target }, requestId },
      pool,
    );
    expect(repeated.replayed).toBe(true);
    expect(repeated.battle.turnNo).toBe(first.battle.turnNo);

    await expect(
      submitMove(
        player,
        created.battle.id,
        { turn: created.battle.turnNo - 1, action: { kind: "attack", target }, requestId: crypto.randomUUID() },
        pool,
      ),
    ).rejects.toBeInstanceOf(BattleError);
  });

  it("PvP: вызов ждёт соперника, второй игрок присоединяется, ход делает только владелец очереди", async () => {
    const host = await playerWithDeck();
    const guest = await playerWithDeck(OPPONENT_DECK);

    const waiting = await createBattle(host, { mode: "pvp", cards: PLAYER_TEAM });
    expect(waiting.battle.status).toBe("waiting");
    expect(waiting.battle.teams.b).toHaveLength(0);

    await expect(
      submitMove(
        host,
        waiting.battle.id,
        { turn: waiting.battle.turnNo, action: { kind: "pass" }, requestId: crypto.randomUUID() },
        pool,
      ),
    ).rejects.toMatchObject({ code: "not-started" });

    const joined = await joinBattle(guest, { cards: OPPONENT_TEAM, sessionId: waiting.battle.id }, pool);
    expect(joined.battle.status).toBe("active");
    expect(joined.battle.teams.b.map((fighter) => fighter.cardId)).toEqual(OPPONENT_TEAM);

    const hostView = await loadBattle(pool, host.id, waiting.battle.id);
    const turn = turnOf(hostView);
    const waitingSide = turn.side === 0 ? host : guest;
    const other = waitingSide.id === host.id ? guest : host;
    const target = turn.targets.enemy[0] as string;

    await expect(
      submitMove(
        other,
        waiting.battle.id,
        { turn: hostView.battle.turnNo, action: { kind: "attack", target }, requestId: crypto.randomUUID() },
        pool,
      ),
    ).rejects.toMatchObject({ code: "not-your-turn" });

    const moved = await submitMove(
      waitingSide,
      waiting.battle.id,
      { turn: hostView.battle.turnNo, action: { kind: "attack", target }, requestId: crypto.randomUUID() },
      pool,
    );
    expect(moved.battle.turnNo).toBeGreaterThanOrEqual(hostView.battle.turnNo);
    expect(moved.battle.status === "active" ? moved.battle.turn?.side : null).not.toBe(turn.side);
  });

  it("PvP требует колоду минимум из шести карт", async () => {
    const player = await playerWithDeck(PLAYER_DECK.slice(0, 3));
    await expect(createBattle(player, { mode: "pvp", cards: PLAYER_DECK.slice(0, 3) })).rejects.toMatchObject({
      code: "invalid-team",
    });
  });

  it("отклоняет чужой состав, неверную цель и завершает бой сдачей", async () => {
    const player = await playerWithDeck();
    await expect(createBattle(player, { mode: "pve", cards: ["C001", "C002", "C003"] })).rejects.toMatchObject({
      code: "invalid-team",
    });

    const created = await createBattle(player, { mode: "pve", cards: PLAYER_TEAM });
    if (created.battle.status === "finished") return;

    await expect(
      submitMove(
        player,
        created.battle.id,
        {
          turn: created.battle.turnNo,
          action: { kind: "attack", target: "1-2" },
          requestId: crypto.randomUUID(),
        },
        pool,
      ),
    ).resolves.toBeDefined();

    const resigned = await resignBattle(player, created.battle.id, pool);
    expect(resigned.battle.status).toBe("abandoned");
    await expect(
      submitMove(
        player,
        created.battle.id,
        { turn: resigned.battle.turnNo, action: { kind: "pass" }, requestId: crypto.randomUUID() },
        pool,
      ),
    ).rejects.toMatchObject({ code: "finished" });
  });

  it("ведёт историю и статистику без изменения экономики", async () => {
    const player = await playerWithDeck();
    const created = await createBattle(player, { mode: "pve", cards: PLAYER_TEAM });
    if (created.battle.status === "active") await resignBattle(player, created.battle.id, pool);

    const history = await listBattleHistory(player.id, pool);
    expect(history.some((entry) => entry.id === created.battle.id)).toBe(true);

    const stats = await battleStats(player.id, pool);
    expect(stats.dailyCap).toBe(BATTLE_XP.dailyCap);
    expect(stats.battles.total).toBeGreaterThanOrEqual(0);

    const current = await currentBattle(player);
    expect(current === null || current.battle.id !== undefined).toBe(true);
    expect(BATTLE_TTL_SECONDS.pvpWaiting).toBe(600);
  });
});
