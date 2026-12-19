import { describe, expect, it } from "vitest";
import { getPool } from "@/lib/db";
import { getGameProfile } from "@/lib/game/packs";
import { ensureStarterPacks } from "@/lib/game/starter-packs";
import { countRows, createPlayer, getPackCount } from "./harness/fixtures";

describe("стартовый грант наборов", () => {
  it("создаёт кошелёк на 20 наборов и ровно одну запись журнала", async () => {
    const pool = getPool();
    const player = await createPlayer(pool);

    await ensureStarterPacks(pool, player.id);
    await ensureStarterPacks(pool, player.id);

    expect(await getPackCount(pool, player.id)).toBe(20);

    const ledger = await pool.query<{ kind: string; amount: number }>(
      `SELECT kind, amount FROM public.pack_transactions WHERE player_id = $1`,
      [player.id],
    );
    expect(ledger.rows).toEqual([{ kind: "grant", amount: 20 }]);
  });

  it("не пополняет существующий пустой кошелёк при повторном входе", async () => {
    const pool = getPool();
    const player = await createPlayer(pool);
    await pool.query(`INSERT INTO public.player_wallets (player_id, pack_count) VALUES ($1, 0)`, [
      player.id,
    ]);

    await ensureStarterPacks(pool, player.id);
    await ensureStarterPacks(pool, player.id);

    expect(await getPackCount(pool, player.id)).toBe(0);
    expect(await countRows(pool, "pack_transactions", player.id)).toBe(0);
  });

  it("getGameProfile выдаёт стартовый грант один раз и читает состояние из БД", async () => {
    const pool = getPool();
    const player = await createPlayer(pool);

    const first = await getGameProfile(player, pool);
    const second = await getGameProfile(player, pool);

    expect(first.packCount).toBe(20);
    expect(second.packCount).toBe(20);
    expect(first.collection.cards).toHaveLength(80);
    expect(first.collection.totalCards).toBe(0);
    expect(await countRows(pool, "pack_transactions", player.id)).toBe(1);
  });
});
