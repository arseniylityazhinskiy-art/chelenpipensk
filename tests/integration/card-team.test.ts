import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { TeamPicker } from "@/app/components/battle/team-picker";
import { getPool } from "@/lib/db";
import { addCardToDeck, getPlayerDeck } from "@/lib/game/decks";
import { createPlayer, grantCard } from "./harness/fixtures";

test("team selection renders persisted IDs once per slot, independent of owned copies", async () => {
  const db = getPool();
  const player = await createPlayer(db);
  for (const id of ["C005", "C008", "C011", "C017", "C022", "C029"]) {
    await grantCard(db, player.id, id, 2);
    await addCardToDeck(player.id, id, db);
  }
  const deck = await getPlayerDeck(player, db);
  const noop = () => undefined;
  const html = renderToStaticMarkup(createElement(TeamPicker, {
    title: "Тест", subtitle: "", deck, loading: false, error: null, busy: false,
    selected: deck.cards.slice(0,3), actionError: null, confirmLabel: "Начать",
    deckMinimum: deck.minimumSize, onToggle: noop, onConfirm: noop,
    onCancel: noop, onReload: noop, onOpenDeck: noop,
  }));
  expect(html.match(/data-mode="mini"/g)).toHaveLength(6);
  expect(html.match(/data-mode="portrait"/g)).toHaveLength(3);
  for (const [index, card] of deck.cards.entries()) {
    expect(html.split(`data-card="${card.id}"`).length - 1).toBe(index < 3 ? 2 : 1);
  }
});
