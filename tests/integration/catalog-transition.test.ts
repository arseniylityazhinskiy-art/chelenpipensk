import { randomBytes } from "node:crypto";
import { Pool } from "pg";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import * as session from "@/lib/auth/session";
import { GET as collectionGET } from "@/app/api/game/collection/route";
import { GET as deckGET } from "@/app/api/game/deck/route";
import * as db from "@/lib/db";
import { GET } from "@/app/api/db-check/route";
import { resetDatabaseHealthCache } from "@/lib/health/database-health";
import { getPlayerDeck } from "@/lib/game/decks";
import { getGameProfile } from "@/lib/game/packs";
import { applySqlFiles, listDeploymentFiles } from "../../scripts/db/deploy";
import { assertSafeTestConfig } from "./harness/config";
import { dropDatabase, recreateDatabase, toDeploymentTarget } from "./harness/database";
import { createPlayer, setPackCount } from "./harness/fixtures";

const config = assertSafeTestConfig();
const target = toDeploymentTarget(config, "chelenpipensk_test_" + randomBytes(6).toString("hex"));
const files = listDeploymentFiles();
const register = () => applySqlFiles(target, [files[3]]);
const migrate = () => applySqlFiles(target, [files[4]]);
let pool: Pool;
let player: Awaited<ReturnType<typeof createPlayer>>;

beforeEach(async () => {
  await recreateDatabase(config, target.database);
  await applySqlFiles(target, files.slice(0, 3));
  pool = new Pool(target);
  player = await createPlayer(pool);
  await setPackCount(pool, player.id, 19);
  await pool.query(`
    INSERT INTO player_collection SELECT id, '1.5', 'C034', 1 FROM players;
    INSERT INTO player_decks(player_id, catalog_version) SELECT id, '1.5' FROM players;
    INSERT INTO pack_openings(player_id, request_id, catalog_version, card_id)
      SELECT id, gen_random_uuid(), '1.5', 'C034' FROM players;
    INSERT INTO pack_transactions(player_id, request_id, kind, amount)
      SELECT id, gen_random_uuid(), 'grant', 20 FROM players;
    INSERT INTO pack_transactions(player_id, request_id, kind, amount)
      SELECT player_id, request_id, 'open', -1 FROM pack_openings;
  `);
});

afterEach(async () => {
  vi.restoreAllMocks();
  resetDatabaseHealthCache();
  await pool.end();
  await dropDatabase(config, target.database);
});

async function snapshot() {
  return (await pool.query(`SELECT
    (SELECT jsonb_agg(p) FROM players p) players,
    (SELECT jsonb_agg(w) FROM player_wallets w) wallets,
    (SELECT jsonb_agg(o) FROM pack_openings o) openings,
    (SELECT jsonb_agg(t ORDER BY id) FROM pack_transactions t) transactions,
    (SELECT jsonb_agg(c ORDER BY catalog_version, card_id) FROM player_collection c) cards,
    (SELECT jsonb_agg(d) FROM player_decks d) decks,
    (SELECT jsonb_agg(dc) FROM player_deck_cards dc) slots`)).rows[0];
}

it.each([false, true])("сохраняет прогресс и историю, карта в колоде %s", async (filled) => {
  if (filled) await pool.query("INSERT INTO player_deck_cards SELECT id, 'C034', 7 FROM player_decks");
  const expected = await snapshot();
  expected.cards[0].catalog_version = expected.decks[0].catalog_version = "1.6";
  await register();
  await migrate();
  await migrate();
  expect(await snapshot()).toEqual(expected);
  await applySqlFiles(target,files.slice(5));
  await applySqlFiles(target, ["202701030001_level_grants.sql"]);
  for (const row of expected.transactions) Object.assign(row, {xp_level:null,level_session:null});
  expected.cards[0].rest_remaining=0;
  expected.players[0].tutorial_status="skipped";
  const profile = await getGameProfile(player, pool);
  expect(profile.packCount).toBe(19);
  expect(profile.collection.totalCards).toBe(1);
  expect(profile.collection.cards.find(c => c.id === "C034")?.quantity).toBe(1);
  const deck = await getPlayerDeck(player, pool);
  expect(deck.deckId).toBe(expected.decks[0].id);
  expect(deck.cards.map(c => c.position)).toEqual(filled ? [7] : []);
  vi.spyOn(db, "getPool").mockReturnValue(pool);
  vi.spyOn(session, "getCurrentPlayer").mockResolvedValue(player);
  expect(await (await collectionGET()).json()).toEqual(profile.collection);
  expect(await (await deckGET()).json()).toEqual(deck);
  expect(await snapshot()).toEqual(expected);
});

it.each([
  "INSERT INTO player_collection SELECT id, '1.6', 'C034', 2 FROM players",
  "UPDATE player_decks SET catalog_version = '1.6'",
  "UPDATE player_collection SET card_id = 'C081'",
  "INSERT INTO player_deck_cards SELECT id, 'C001', 1 FROM player_decks",
  "UPDATE catalog_releases SET content_hash = repeat('0',64) WHERE version = '1.5'",
  "UPDATE catalog_releases SET content_hash = repeat('0',64) WHERE version = '1.6'",
  `INSERT INTO battle_sessions(mode,status,catalog_version,player_a,team_a,seed,expires_at)
   SELECT 'pvp','waiting','1.5',id,'[{"cardId":"C001"},{"cardId":"C002"},{"cardId":"C003"}]',
          repeat('a',64),now()+interval '1 hour' FROM players`,
  // Force failure of the second UPDATE after the inventory has changed.
  "ALTER TABLE player_decks ADD CHECK (catalog_version = '1.5')",
])("отменяет перенос при %s", async (sql) => {
  await register();
  await pool.query(sql);
  const before = await snapshot();
  await expect(migrate()).rejects.toThrow();
  expect(await snapshot()).toEqual(before);
});

it.each([false, true])("db-check возвращает 503 без корректной 1.6, регистрация %s", async (registered) => {
  if (registered) {
    await register();
    await pool.query("UPDATE catalog_releases SET content_hash = repeat('0',64) WHERE version = '1.6'");
  }
  vi.spyOn(db, "getPool").mockReturnValue(pool);
  resetDatabaseHealthCache();
  const response = await GET(new Request("http://localhost/api/db-check"));
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({ ok: false, checkedAt: expect.any(String) });
});

it("adds crafting to a populated 1.6 database without changing existing rows",async()=>{
  await register();
  await migrate();
  const before=await snapshot();
  await applySqlFiles(target,[files[5]]);
  expect(await snapshot()).toEqual(before);
  await expect(pool.query("UPDATE player_collection SET quantity=-1")).rejects.toMatchObject({code:"23514"});
  await applySqlFiles(target,files.slice(6));
  await pool.query("UPDATE player_collection SET quantity=0");
  expect((await getGameProfile(player,pool)).collection.progress).toBe(1);
});
