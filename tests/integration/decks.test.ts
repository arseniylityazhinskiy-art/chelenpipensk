import { describe, expect, it } from "vitest";
import catalog from "@/lib/catalog.json";
import { getPool } from "@/lib/db";
import { addCardToDeck, getPlayerDeck, removeCardFromDeck } from "@/lib/game/decks";
import { createPlayer, grantCard } from "./harness/fixtures";

const COMMON_CARD = catalog.cards.find((card) => card.rarity === "common")!;
const SAME_CHARACTER_OTHER_RARITY = catalog.cards.find(
  (card) => card.characterId === COMMON_CARD.characterId && card.rarity === "uncommon",
)!;
const OTHER_CARD = catalog.cards.find((card) => card.characterId !== COMMON_CARD.characterId)!;

describe("колода на реальной базе", () => {
  it("сохраняет принадлежащую карту и возвращает состав из PostgreSQL", async () => {
    const pool = getPool();
    const player = await createPlayer(pool);
    await grantCard(pool, player.id, COMMON_CARD.id);

    await addCardToDeck(player.id, COMMON_CARD.id, pool);
    const deck = await getPlayerDeck(player, pool);

    expect(deck.count).toBe(1);
    expect(deck.isReady).toBe(false);
    expect(deck.cards.map((card) => card.id)).toEqual([COMMON_CARD.id]);
    expect(deck.cards[0]?.position).toBe(1);
    expect(deck.collection.map((card) => card.id)).toEqual([COMMON_CARD.id]);
  });

  it("отклоняет карту, которой нет в коллекции, и не создаёт записей в колоде", async () => {
    const pool = getPool();
    const player = await createPlayer(pool);

    await expect(addCardToDeck(player.id, COMMON_CARD.id, pool)).rejects.toMatchObject({
      code: "not-owned",
    });

    const deck = await getPlayerDeck(player, pool);
    expect(deck.count).toBe(0);
  });

  it("не допускает вторую карту того же персонажа и редкости", async () => {
    const pool = getPool();
    const player = await createPlayer(pool);
    await grantCard(pool, player.id, COMMON_CARD.id, 5);

    await addCardToDeck(player.id, COMMON_CARD.id, pool);

    await expect(addCardToDeck(player.id, COMMON_CARD.id, pool)).rejects.toMatchObject({
      code: "same-character-rarity",
    });

    const deck = await getPlayerDeck(player, pool);
    expect(deck.count).toBe(1);
  });

  it("разрешает тому же персонажу другую редкость", async () => {
    const pool = getPool();
    const player = await createPlayer(pool);
    await grantCard(pool, player.id, COMMON_CARD.id);
    await grantCard(pool, player.id, SAME_CHARACTER_OTHER_RARITY.id);

    await addCardToDeck(player.id, COMMON_CARD.id, pool);
    await addCardToDeck(player.id, SAME_CHARACTER_OTHER_RARITY.id, pool);

    const deck = await getPlayerDeck(player, pool);
    expect(deck.count).toBe(2);
    expect(deck.cards.map((card) => card.id)).toEqual([
      COMMON_CARD.id,
      SAME_CHARACTER_OTHER_RARITY.id,
    ]);
  });

  it("сообщает об отсутствии карты при удалении и не переиспользует позиции", async () => {
    const pool = getPool();
    const player = await createPlayer(pool);
    await grantCard(pool, player.id, COMMON_CARD.id);
    await grantCard(pool, player.id, OTHER_CARD.id);

    await addCardToDeck(player.id, COMMON_CARD.id, pool);
    await addCardToDeck(player.id, OTHER_CARD.id, pool);

    await expect(removeCardFromDeck(player.id, SAME_CHARACTER_OTHER_RARITY.id, pool)).rejects
      .toMatchObject({ code: "not-in-deck" });

    await removeCardFromDeck(player.id, COMMON_CARD.id, pool);
    await addCardToDeck(player.id, COMMON_CARD.id, pool);

    const deck = await getPlayerDeck(player, pool);
    const positions = deck.cards.map((card) => card.position);
    expect(deck.count).toBe(2);
    expect(new Set(positions).size).toBe(positions.length);
    expect(Math.max(...positions)).toBe(3);
  });

  it("сериализует параллельные добавления одной и той же карты", async () => {
    const pool = getPool();
    const player = await createPlayer(pool);
    await grantCard(pool, player.id, COMMON_CARD.id, 3);

    const results = await Promise.allSettled([
      addCardToDeck(player.id, COMMON_CARD.id, pool),
      addCardToDeck(player.id, COMMON_CARD.id, pool),
    ]);

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((result) => result.status === "rejected");
    expect(rejected).toBeDefined();
    expect((rejected as PromiseRejectedResult).reason).toMatchObject({
      code: "same-character-rarity",
    });

    const deck = await getPlayerDeck(player, pool);
    expect(deck.count).toBe(1);
  });
});
