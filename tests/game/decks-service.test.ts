import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import catalog from "@/lib/catalog.json";
import { addCardToDeck, DeckOperationError, getPlayerDeck, removeCardFromDeck } from "@/lib/game/decks";

function makeClient(ownedQuantity: number, deckCardIds: string[] = []) {
  const calls: { sql: string; values?: unknown[] }[] = [];
  const client = {
    query: vi.fn(async (sql: string, values?: unknown[]) => {
      calls.push({ sql, values });
      if (sql.includes("INSERT INTO public.player_decks")) return { rows: [] };
      if (sql.includes("SELECT id::text AS id") && sql.includes("WHERE player_id = $1")) return { rows: [{ id: "deck-1", catalogVersion: "1.5" }] };
      if (sql.includes("FROM public.player_collection")) return { rows: ownedQuantity > 0 ? [{ cardId: catalog.cards[0].id, quantity: ownedQuantity }] : [] };
      if (sql.includes("SELECT card_id AS \"cardId\" FROM public.player_deck_cards")) return { rows: deckCardIds.map((cardId) => ({ cardId })) };
      if (sql.includes("MAX(position)")) return { rows: [{ position: deckCardIds.length + 1 }] };
      if (sql.includes("DELETE FROM public.player_deck_cards")) return { rows: [{ card_id: values?.[1] }], rowCount: 1 };
      return { rows: [], rowCount: 1 };
    }),
    release: vi.fn(),
  };
  const pool = { connect: vi.fn().mockResolvedValue(client) } as never;
  return { client, pool, calls };
}

describe("deck database operations", () => {
  it("reloads the persisted composition and readiness from PostgreSQL", async () => {
    const storedCards = catalog.cards.slice(0, 15);
    const query = vi.fn(async (sql: string) => {
      if (sql.includes("INSERT INTO public.player_decks")) return { rows: [] };
      if (sql.includes("SELECT id::text AS id")) return { rows: [{ id: "deck-1", catalogVersion: "1.5" }] };
      if (sql.includes("FROM public.player_deck_cards AS dc")) return { rows: storedCards.map((card, index) => ({ cardId: card.id, position: index + 1, quantity: 1 })) };
      return { rows: storedCards.map((card) => ({ cardId: card.id, quantity: 2 })) };
    });
    const deck = await getPlayerDeck({ id: "session-player", telegramId: "4", displayName: "Player", username: null, avatarUrl: null, xp: 0 }, { query } as never);
    expect(deck.count).toBe(15);
    expect(deck.isReady).toBe(true);
    expect(deck.cards.map(({ id }) => id)).toEqual(storedCards.map(({ id }) => id));
    expect(deck.collection[0].quantity).toBe(2);
  });

  it("locks the player's single deck, checks owned copies, and inserts only the catalog card", async () => {
    const { client, pool, calls } = makeClient(2);
    await addCardToDeck("session-player", catalog.cards[0].id, pool);
    const deckLock = calls.find(({ sql }) => sql.includes("FROM public.player_decks WHERE player_id = $1 FOR UPDATE"));
    const collectionLock = calls.find(({ sql }) => sql.includes("FROM public.player_collection") && sql.includes("FOR UPDATE"));
    const insertion = calls.find(({ sql }) => sql.includes("INSERT INTO public.player_deck_cards"));
    expect(deckLock?.values).toEqual(["session-player"]);
    expect(collectionLock?.values).toEqual(["session-player", "1.5", catalog.cards[0].id]);
    expect(insertion?.values).toEqual(["deck-1", catalog.cards[0].id, 1]);
    expect(calls.at(-1)?.sql).toBe("COMMIT");
    expect(client.release).toHaveBeenCalledOnce();
  });

  it("rejects unowned cards and rolls the operation back without inserting", async () => {
    const { client, pool, calls } = makeClient(0);
    await expect(addCardToDeck("session-player", catalog.cards[0].id, pool)).rejects.toMatchObject<Partial<DeckOperationError>>({ code: "not-owned" });
    expect(calls.some(({ sql }) => sql.includes("INSERT INTO public.player_deck_cards"))).toBe(false);
    expect(calls.at(-1)?.sql).toBe("ROLLBACK");
    expect(client.release).toHaveBeenCalledOnce();
  });

  it("serializes concurrent additions so the same character and rarity cannot be inserted twice", async () => {
    let tail = Promise.resolve();
    const stored = new Set<string>();
    let insertCount = 0;
    let lockQueryCount = 0;
    const pool = {
      connect: async () => {
        let releaseTransaction = () => {};
        return {
          query: async (sql: string, values?: unknown[]) => {
            if (sql === "BEGIN") {
              const previous = tail;
              tail = new Promise<void>((resolve) => { releaseTransaction = resolve; });
              await previous;
              return { rows: [] };
            }
            if (sql === "COMMIT" || sql === "ROLLBACK") { releaseTransaction(); return { rows: [] }; }
            if (sql.includes("INSERT INTO public.player_decks")) return { rows: [] };
            if (sql.includes("FROM public.player_decks WHERE player_id = $1 FOR UPDATE")) { lockQueryCount += 1; return { rows: [{ id: "deck-1", catalogVersion: "1.5" }] }; }
            if (sql.includes("FROM public.player_decks WHERE player_id = $1")) return { rows: [{ id: "deck-1", catalogVersion: "1.5" }] };
            if (sql.includes("FROM public.player_collection")) return { rows: [{ cardId: catalog.cards[0].id, quantity: 3 }] };
            if (sql.includes("SELECT card_id AS \"cardId\" FROM public.player_deck_cards")) return { rows: [...stored].map((cardId) => ({ cardId })) };
            if (sql.includes("MAX(position)")) return { rows: [{ position: stored.size + 1 }] };
            if (sql.includes("INSERT INTO public.player_deck_cards")) { insertCount += 1; stored.add(String(values?.[1])); return { rows: [] }; }
            return { rows: [], rowCount: 1 };
          },
          release: vi.fn(),
        };
      },
    } as never;
    const results = await Promise.allSettled([
      addCardToDeck("session-player", catalog.cards[0].id, pool),
      addCardToDeck("session-player", catalog.cards[0].id, pool),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((result) => result.status === "rejected")).toHaveLength(1);
    expect(insertCount).toBe(1);
    expect(lockQueryCount).toBe(2);
  });

  it("serializes concurrent additions so the same character and rarity cannot be inserted twice", async () => {
    let tail = Promise.resolve();
    const stored = new Set<string>();
    let insertCount = 0;
    let lockQueryCount = 0;
    const pool = {
      connect: async () => {
        let releaseTransaction = () => {};
        return {
          query: async (sql: string, values?: unknown[]) => {
            if (sql === "BEGIN") {
              const previous = tail;
              tail = new Promise<void>((resolve) => { releaseTransaction = resolve; });
              await previous;
              return { rows: [] };
            }
            if (sql === "COMMIT" || sql === "ROLLBACK") { releaseTransaction(); return { rows: [] }; }
            if (sql.includes("INSERT INTO public.player_decks")) return { rows: [] };
            if (sql.includes("FROM public.player_decks WHERE player_id = $1 FOR UPDATE")) { lockQueryCount += 1; return { rows: [{ id: "deck-1", catalogVersion: "1.5" }] }; }
            if (sql.includes("FROM public.player_decks WHERE player_id = $1")) return { rows: [{ id: "deck-1", catalogVersion: "1.5" }] };
            if (sql.includes("FROM public.player_collection")) return { rows: [{ cardId: catalog.cards[0].id, quantity: 3 }] };
            if (sql.includes("SELECT card_id AS \"cardId\" FROM public.player_deck_cards")) return { rows: [...stored].map((cardId) => ({ cardId })) };
            if (sql.includes("MAX(position)")) return { rows: [{ position: stored.size + 1 }] };
            if (sql.includes("INSERT INTO public.player_deck_cards")) { insertCount += 1; stored.add(String(values?.[1])); return { rows: [] }; }
            return { rows: [], rowCount: 1 };
          },
          release: vi.fn(),
        };
      },
    } as never;
    const results = await Promise.allSettled([
      addCardToDeck("session-player", catalog.cards[0].id, pool),
      addCardToDeck("session-player", catalog.cards[0].id, pool),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((result) => result.status === "rejected")).toHaveLength(1);
    expect(insertCount).toBe(1);
    expect(lockQueryCount).toBe(2);
  });

  it("removes a card within the locked player deck and commits", async () => {
    const { client, pool, calls } = makeClient(1);
    await removeCardFromDeck("session-player", catalog.cards[0].id, pool);
    const deletion = calls.find(({ sql }) => sql.includes("DELETE FROM public.player_deck_cards"));
    expect(deletion?.values).toEqual(["deck-1", catalog.cards[0].id]);
    expect(calls.at(-1)?.sql).toBe("COMMIT");
    expect(client.release).toHaveBeenCalledOnce();
  });
});
