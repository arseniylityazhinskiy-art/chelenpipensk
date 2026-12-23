import { describe, expect, it } from "vitest";
import catalog from "@/lib/catalog.json";
import { getPool } from "@/lib/db";
import { openPackForPlayer } from "@/lib/game/packs";
import { STARTER_GRANT_REQUEST_ID, ensureStarterPacks } from "@/lib/game/starter-packs";
import {
  countRows,
  createPlayer,
  getOwnedQuantity,
  getPackCount,
  setPackCount,
} from "./harness/fixtures";

const FIRST_CARD = catalog.cards[0];
const SECOND_CARD = catalog.cards[1];
const REQUEST_ID = "a7e875a1-23a5-4e16-a3da-4a980e0e0e01";
const SECOND_REQUEST_ID = "a7e875a1-23a5-4e16-a3da-4a980e0e0e02";

describe("открытие набора на реальной базе", () => {
  it("списывает набор, добавляет карту в коллекцию и пишет историю и журнал", async () => {
    const pool = getPool();
    const player = await createPlayer(pool);
    await setPackCount(pool, player.id, 1);

    const result = await openPackForPlayer(player.id, REQUEST_ID, pool, () => FIRST_CARD);

    expect(result).toMatchObject({ packCount: 0, replayed: false });
    expect(result?.card.id).toBe(FIRST_CARD.id);
    expect(await getPackCount(pool, player.id)).toBe(0);
    expect(await getOwnedQuantity(pool, player.id, FIRST_CARD.id)).toBe(1);

    const opening = await pool.query<{ cardId: string; catalogVersion: string }>(
      `SELECT card_id AS "cardId", catalog_version AS "catalogVersion"
         FROM public.pack_openings
        WHERE player_id = $1 AND request_id = $2`,
      [player.id, REQUEST_ID],
    );
    expect(opening.rows[0]).toEqual({ cardId: FIRST_CARD.id, catalogVersion: "1.6" });

    const ledger = await pool.query<{ kind: string; amount: number }>(
      `SELECT kind, amount FROM public.pack_transactions WHERE player_id = $1`,
      [player.id],
    );
    expect(ledger.rows).toEqual([{ kind: "open", amount: -1 }]);
  });

  it("увеличивает количество дубликата, а не создаёт вторую строку коллекции", async () => {
    const pool = getPool();
    const player = await createPlayer(pool);
    await setPackCount(pool, player.id, 2);

    await openPackForPlayer(player.id, REQUEST_ID, pool, () => FIRST_CARD);
    await openPackForPlayer(player.id, SECOND_REQUEST_ID, pool, () => FIRST_CARD);

    expect(await getOwnedQuantity(pool, player.id, FIRST_CARD.id)).toBe(2);
    const rows = await pool.query(
      `SELECT 1 FROM public.player_collection
        WHERE player_id = $1 AND catalog_version = '1.6' AND card_id = $2`,
      [player.id, FIRST_CARD.id],
    );
    expect(rows.rowCount).toBe(1);
  });

  it("повторный запрос с тем же requestId возвращает сохранённый результат без новых записей", async () => {
    const pool = getPool();
    const player = await createPlayer(pool);
    await setPackCount(pool, player.id, 2);

    const first = await openPackForPlayer(player.id, REQUEST_ID, pool, () => FIRST_CARD);
    const second = await openPackForPlayer(player.id, REQUEST_ID, pool, () => {
      throw new Error("Повторный запрос не должен выбирать карту заново.");
    });

    expect(first).toMatchObject({ packCount: 1, replayed: false });
    expect(second).toMatchObject({ packCount: 1, replayed: true });
    expect(second?.card.id).toBe(FIRST_CARD.id);
    expect(await getPackCount(pool, player.id)).toBe(1);
    expect(await getOwnedQuantity(pool, player.id, FIRST_CARD.id)).toBe(1);
    expect(await countRows(pool, "pack_openings", player.id)).toBe(1);
    expect(await countRows(pool, "pack_transactions", player.id)).toBe(1);
  });

  it("при остатке в один набор из двух параллельных запросов проходит ровно один", async () => {
    const pool = getPool();
    const player = await createPlayer(pool);
    await setPackCount(pool, player.id, 1);

    const results = await Promise.all([
      openPackForPlayer(player.id, REQUEST_ID, pool, () => FIRST_CARD),
      openPackForPlayer(player.id, SECOND_REQUEST_ID, pool, () => SECOND_CARD),
    ]);

    expect(results.filter((result) => result !== null)).toHaveLength(1);
    expect(results.filter((result) => result === null)).toHaveLength(1);
    expect(await getPackCount(pool, player.id)).toBe(0);
    expect(await countRows(pool, "pack_openings", player.id)).toBe(1);
    expect(await countRows(pool, "pack_transactions", player.id)).toBe(1);
  });

  it("возвращает null при пустом кошельке и ничего не записывает", async () => {
    const pool = getPool();
    const player = await createPlayer(pool);
    await setPackCount(pool, player.id, 0);

    const result = await openPackForPlayer(player.id, REQUEST_ID, pool, () => FIRST_CARD);

    expect(result).toBeNull();
    expect(await countRows(pool, "pack_openings", player.id)).toBe(0);
    expect(await countRows(pool, "pack_transactions", player.id)).toBe(0);
    expect(await getPackCount(pool, player.id)).toBe(0);
  });

  it("отклоняет зарезервированный requestId стартового гранта, не меняя данные", async () => {
    const pool = getPool();
    const player = await createPlayer(pool);
    await ensureStarterPacks(pool, player.id);

    const packsBefore = await getPackCount(pool, player.id);
    expect(packsBefore).toBe(20);
    expect(await countRows(pool, "pack_openings", player.id)).toBe(0);
    expect(await countRows(pool, "pack_transactions", player.id)).toBe(1);

    await expect(
      openPackForPlayer(player.id, STARTER_GRANT_REQUEST_ID, pool, () => FIRST_CARD),
    ).rejects.toMatchObject({ code: "reserved-request-id" });

    expect(await getPackCount(pool, player.id)).toBe(packsBefore);
    expect(await getOwnedQuantity(pool, player.id, FIRST_CARD.id)).toBe(0);
    expect(await countRows(pool, "pack_openings", player.id)).toBe(0);
    expect(await countRows(pool, "pack_transactions", player.id)).toBe(1);

    const grant = await pool.query<{ kind: string; amount: number }>(
      `SELECT kind, amount FROM public.pack_transactions
        WHERE player_id = $1 AND request_id = $2`,
      [player.id, STARTER_GRANT_REQUEST_ID],
    );
    expect(grant.rows).toEqual([{ kind: "grant", amount: 20 }]);
  });

  it("после отказа с зарезервированным requestId обычное открытие работает", async () => {
    const pool = getPool();
    const player = await createPlayer(pool);
    await ensureStarterPacks(pool, player.id);

    await expect(
      openPackForPlayer(player.id, STARTER_GRANT_REQUEST_ID, pool, () => FIRST_CARD),
    ).rejects.toMatchObject({ code: "reserved-request-id" });

    const opened = await openPackForPlayer(player.id, REQUEST_ID, pool, () => FIRST_CARD);
    expect(opened).toMatchObject({ packCount: 19, replayed: false });

    const replay = await openPackForPlayer(player.id, REQUEST_ID, pool, () => {
      throw new Error("Повторный запрос не должен выбирать карту заново.");
    });
    expect(replay).toMatchObject({ packCount: 19, replayed: true });

    expect(await getPackCount(pool, player.id)).toBe(19);
    expect(await countRows(pool, "pack_openings", player.id)).toBe(1);
    expect(await countRows(pool, "pack_transactions", player.id)).toBe(2);
  });
});
