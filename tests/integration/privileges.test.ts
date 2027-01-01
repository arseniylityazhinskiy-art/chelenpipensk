import { craftCard } from "@/lib/game/craft";
import { randomBytes } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import catalog from "@/lib/catalog.json";
import { getPool } from "@/lib/db";
import { addCardToDeck, getPlayerDeck, removeCardFromDeck } from "@/lib/game/decks";
import { getGameProfile, openPackForPlayer } from "@/lib/game/packs";
import { ensureStarterPacks } from "@/lib/game/starter-packs";
import {
  createSession,
  findPlayerBySessionToken,
  revokeSessionToken,
} from "@/lib/auth/session";
import { checkAuthRateLimit } from "@/lib/auth/rate-limit";
import { APP_ROLE } from "../../scripts/db/deploy";
import { assertSafeTestConfig } from "./harness/config";
import { createPlayer, grantCard, setPackCount } from "./harness/fixtures";

const PASSWORD = randomBytes(24).toString("hex");
const REQUEST_ID = "b7e875a1-23a5-4e16-a3da-4a980e0e0e01";
const FIRST_CARD = catalog.cards[0];
const SECOND_CARD = catalog.cards[1];

let appPool: Pool;

beforeAll(async () => {
  const config = assertSafeTestConfig();

  // Пароль задаётся только для временной тестовой базы и не хранится в репозитории.
  await getPool().query(`ALTER ROLE ${APP_ROLE} WITH PASSWORD '${PASSWORD}'`);

  appPool = new Pool({
    host: config.host,
    port: config.port,
    database: config.database,
    user: APP_ROLE,
    password: PASSWORD,
    max: 2,
    connectionTimeoutMillis: 5_000,
  });

  process.env.TRUSTED_PROXY_IP_HEADER = "x-real-ip";
});

afterAll(async () => {
  await appPool?.end();
});

describe("роль приложения chelenpipensk_app", () => {
  it("не является суперпользователем и не может управлять кластером", async () => {
    const result = await getPool().query<{
      superuser: boolean;
      canLogin: boolean;
      canCreateDb: boolean;
      canCreateRole: boolean;
      bypassRls: boolean;
    }>(
      `SELECT rolsuper AS superuser,
              rolcanlogin AS "canLogin",
              rolcreatedb AS "canCreateDb",
              rolcreaterole AS "canCreateRole",
              rolbypassrls AS "bypassRls"
         FROM pg_roles WHERE rolname = $1`,
      [APP_ROLE],
    );

    expect(result.rows[0]).toEqual({
      superuser: false,
      canLogin: true,
      canCreateDb: false,
      canCreateRole: false,
      bypassRls: false,
    });
  });

  it("выполняет все операции, которые использует приложение", async () => {
    const player = await createPlayer(getPool());

    await ensureStarterPacks(appPool, player.id);
    const profile = await getGameProfile(player, appPool);
    expect(profile.packCount).toBe(20);

    await setPackCount(appPool, player.id, 3);
    const opened = await openPackForPlayer(player.id, REQUEST_ID, appPool, () => FIRST_CARD);
    expect(opened).toMatchObject({ packCount: 2, replayed: false });

    await grantCard(getPool(), player.id, SECOND_CARD.id);
    await addCardToDeck(player.id, SECOND_CARD.id, appPool);
    const deck = await getPlayerDeck(player, appPool);
    expect(deck.count).toBe(1);

    await removeCardFromDeck(player.id, SECOND_CARD.id, appPool);
    expect((await getPlayerDeck(player, appPool)).count).toBe(0);

    const session = await createSession(appPool, player.id);
    expect((await findPlayerBySessionToken(appPool, session.token))?.id).toBe(player.id);
    await revokeSessionToken(appPool, session.token);
    expect(await findPlayerBySessionToken(appPool, session.token)).toBeNull();

    const limit = await checkAuthRateLimit(
      appPool,
      new Request("http://localhost/api/auth/telegram", { headers: { "x-real-ip": "203.0.113.50" } }),
      "privilege-test-secret",
    );
    expect(limit.allowed).toBe(true);

    const health = await appPool.query<{ found: boolean }>(
      `SELECT EXISTS (SELECT 1 FROM public.catalog_releases WHERE version = $1) AS found`,
      ["1.6"],
    );
    expect(health.rows[0]?.found).toBe(true);
  });

  it("не может менять схему базы данных", async () => {
    const statements = [
      "CREATE TABLE public.hacked (id integer)",
      "ALTER TABLE public.players ADD COLUMN hacked integer",
      "DROP TABLE public.players",
      "TRUNCATE public.players",
      "CREATE ROLE hacked_role",
      "SET ROLE postgres",
    ];

    for (const statement of statements) {
      await expect(appPool.query(statement), statement).rejects.toMatchObject({ code: "42501" });
    }
  });

  it("не может удалять игровые данные и менять справочник каталога", async () => {
    const statements = [
      "DELETE FROM public.players",
      "DELETE FROM public.pack_transactions",
      "DELETE FROM public.battle_sessions",
      "DELETE FROM public.battle_actions",
      "DELETE FROM public.battle_rewards",
      "UPDATE public.battle_actions SET side = side",
      "UPDATE public.catalog_releases SET source = source",
      "INSERT INTO public.catalog_releases (version, source) VALUES ('9.9', 'hack')",
    ];

    for (const statement of statements) {
      await expect(appPool.query(statement), statement).rejects.toMatchObject({ code: "42501" });
    }
  });
});

it("runtime can craft but cannot edit or erase the journal",async()=>{
  const p=await createPlayer(getPool());
  await grantCard(getPool(),p.id,"C001",3);
  await craftCard(p.id,"C001",REQUEST_ID,appPool);
  for (const sql of ["DELETE FROM card_crafts","UPDATE card_crafts SET spent=3"])
    await expect(appPool.query(sql)).rejects.toMatchObject({code:"42501"});
});

it("runtime grants earned levels without ledger update rights", async () => {
  const p = await createPlayer(getPool());
  await getPool().query("UPDATE players SET xp=700 WHERE id=$1",[p.id]);
  expect((await getGameProfile({...p,xp:700},appPool)).packCount).toBe(26);
  expect((await getGameProfile({...p,xp:700},appPool)).packCount).toBe(26);
});
