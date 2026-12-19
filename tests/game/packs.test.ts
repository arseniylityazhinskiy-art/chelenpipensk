import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import catalog from "@/lib/catalog.json";
import { choosePackCard } from "@/lib/game/pack-reward";
import { getGameProfile, openPackForPlayer } from "@/lib/game/packs";
import { STARTER_GRANT_REQUEST_ID } from "@/lib/game/starter-packs";
import type { CurrentPlayer } from "@/lib/auth/session";

afterEach(() => vi.restoreAllMocks());

describe("server pack selection", () => {
  it.each([
    [0, "common"], [49, "common"], [50, "uncommon"], [74, "uncommon"],
    [75, "rare"], [89, "rare"], [90, "epic"], [97, "epic"], [98, "legendary"], [99, "legendary"],
  ] as const)("uses approved weighted boundary %i", (roll, rarity) => {
    const calls: number[] = [];
    const card = choosePackCard((max) => { calls.push(max); return calls.length === 1 ? roll : 0; });
    expect(card.rarity).toBe(rarity);
    expect(calls[0]).toBe(100);
    expect(calls[1]).toBe(catalog.cards.filter((entry) => entry.rarity === rarity).length);
  });

  it("selects every rarity candidate by exact deterministic index", () => {
    for (const rarity of catalog.rarities) {
      const candidates = catalog.cards.filter((card) => card.rarity === rarity.id);
      expect(candidates.length).toBeGreaterThan(0);
      expect(choosePackCard((max) => max === 100 ? catalog.rarities.slice(0, catalog.rarities.findIndex((entry) => entry.id === rarity.id)).reduce((sum, entry) => sum + entry.dropChance, 0) : max - 1)).toEqual(candidates.at(-1));
    }
  });
});

const player: CurrentPlayer = { id: "player-1", telegramId: "123456", displayName: "Test", username: null, avatarUrl: null, xp: 0 };

describe("зарезервированный requestId стартового гранта", () => {
  it("отклоняется до открытия транзакции", async () => {
    const connect = vi.fn();

    await expect(
      openPackForPlayer(player.id, STARTER_GRANT_REQUEST_ID, { connect } as never),
    ).rejects.toMatchObject({ code: "reserved-request-id" });

    expect(connect).not.toHaveBeenCalled();
  });

  it("не мешает обычному UUID открыть транзакцию", async () => {
    const connect = vi.fn().mockResolvedValue({
      query: vi.fn(async (sql: string) =>
        sql.includes("SELECT pack_count") ? { rows: [{ packCount: 0 }] } : { rows: [] }),
      release: vi.fn(),
    });

    const result = await openPackForPlayer(
      player.id,
      "a7e875a1-23a5-4e16-a3da-4a980e0e0e09",
      { connect } as never,
    );

    expect(result).toBeNull();
    expect(connect).toHaveBeenCalledOnce();
  });
});

describe("database backed game state and pack opening", () => {
  it("returns only database owned quantities combined with the approved full catalog", async () => {
    const query = vi.fn()
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [{ packCount: 19 }] })
      .mockResolvedValueOnce({ rows: [{ cardId: catalog.cards[0].id, quantity: 2 }] });
    const pool = { query } as never;
    const profile = await getGameProfile(player, pool);
    expect(profile.packCount).toBe(19);
    expect(profile.collection.cards).toHaveLength(80);
    expect(profile.collection.totalCards).toBe(2);
    expect(profile.collection.uniqueCards).toBe(1);
    expect(profile.collection.cards.find((card) => card.id === catalog.cards[0].id)?.quantity).toBe(2);
    expect(profile.collection.cards.filter((card) => card.quantity === 0)).toHaveLength(79);
    expect(query.mock.calls[0][0]).toContain("FROM new_wallet");
  });

  it("spends one pack, increments duplicate ownership, and a repeated request replays without writes", async () => {
    const requestId = "a7e875a1-23a5-4e16-a3da-4a980e0e0e01";
    const selected = catalog.cards[0];
    let remaining = 20;
    let opening: string | null = null;
    let quantity = 1;
    const allCalls: string[] = [];
    const client = { query: vi.fn(async (sql: string) => {
      allCalls.push(sql);
      if (sql === "BEGIN" || sql === "COMMIT" || sql === "ROLLBACK") return { rows: [] };
      if (sql.includes("SELECT pack_count")) return { rows: [{ packCount: remaining }] };
      if (sql.includes("SELECT card_id AS \"cardId\" FROM public.pack_openings")) return { rows: opening ? [{ cardId: opening }] : [] };
      if (sql.includes("UPDATE public.player_wallets")) { remaining -= 1; return { rows: [] }; }
      if (sql.includes("INSERT INTO public.player_collection")) { quantity += 1; return { rows: [] }; }
      if (sql.includes("INSERT INTO public.pack_openings")) { opening = selected.id; return { rows: [] }; }
      return { rows: [] };
    }), release: vi.fn() };
    const pool = { connect: vi.fn().mockResolvedValue(client) } as never;

    const first = await openPackForPlayer(player.id, requestId, pool, () => selected);
    const writeCountAfterFirst = allCalls.filter((sql) => sql.includes("UPDATE public.player_wallets") || sql.includes("INSERT INTO public.player_collection") || sql.includes("INSERT INTO public.pack_openings") || sql.includes("INSERT INTO public.pack_transactions")).length;
    const second = await openPackForPlayer(player.id, requestId, pool, () => { throw new Error("must not redraw"); });

    expect(first).toMatchObject({ card: selected, packCount: 19, replayed: false });
    expect(second).toMatchObject({ card: selected, packCount: 19, replayed: true });
    expect(quantity).toBe(2);
    expect(remaining).toBe(19);
    expect(allCalls.filter((sql) => sql.includes("UPDATE public.player_wallets") || sql.includes("INSERT INTO public.player_collection") || sql.includes("INSERT INTO public.pack_openings") || sql.includes("INSERT INTO public.pack_transactions"))).toHaveLength(writeCountAfterFirst);
  });

  it("rejects opening with an empty wallet and rolls back all writes on a database failure", async () => {
    const emptyClient = { query: vi.fn(async (sql: string) => sql.includes("SELECT pack_count") ? { rows: [{ packCount: 0 }] } : { rows: [] }), release: vi.fn() };
    const noPacks = await openPackForPlayer(player.id, "a7e875a1-23a5-4e16-a3da-4a980e0e0e02", { connect: vi.fn().mockResolvedValue(emptyClient) } as never);
    expect(noPacks).toBeNull();
    expect(emptyClient.query.mock.calls.map(([sql]) => sql)).toContain("ROLLBACK");

    const failingClient = { query: vi.fn(async (sql: string) => {
      if (sql.includes("SELECT pack_count")) return { rows: [{ packCount: 1 }] };
      if (sql.includes("SELECT card_id AS \"cardId\"")) return { rows: [] };
      if (sql.includes("INSERT INTO public.player_collection")) throw new Error("db failure");
      return { rows: [] };
    }), release: vi.fn() };
    await expect(openPackForPlayer(player.id, "a7e875a1-23a5-4e16-a3da-4a980e0e0e03", { connect: vi.fn().mockResolvedValue(failingClient) } as never, () => catalog.cards[1])).rejects.toThrow("db failure");
    expect(failingClient.query.mock.calls.map(([sql]) => sql)).toContain("ROLLBACK");
    expect(failingClient.release).toHaveBeenCalledOnce();
  });
});
