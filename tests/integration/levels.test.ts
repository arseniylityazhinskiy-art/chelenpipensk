import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { getPool } from "@/lib/db";
import { createOrUpdatePlayerAndSession } from "@/lib/auth/player";
import { getGameProfile } from "@/lib/game/packs";
import { battleStats } from "@/lib/battle/service";
import { createPlayer, getPackCount, setPackCount } from "./harness/fixtures";

const pool = getPool();

it("login and profile races backfill levels 2–10 once, preserving an empty wallet",async()=>{
  const p = await createPlayer(pool);
  await setPackCount(pool,p.id,0);
  await pool.query("UPDATE players SET xp=2700 WHERE id=$1",[p.id]);
  const player = {...p,xp:2700};
  await Promise.all(Array.from({length:8}, async (_,i) => i%2 ?
    createOrUpdatePlayerAndSession(player,pool) : getGameProfile(player,pool)));
  expect(await getPackCount(pool,p.id)).toBe(13);
  expect(await battleStats(p.id,pool)).toMatchObject({levelPacks:13,xp:2700,xpToday:0});
  const {rows}=await pool.query("SELECT xp_level,amount,level_session FROM pack_transactions WHERE player_id=$1 ORDER BY xp_level",[p.id]);
  expect(rows).toEqual([1,1,1,3,1,1,1,1,3].map((amount,i)=>({amount,xp_level:i+2,level_session:null})));
  await createOrUpdatePlayerAndSession(player,pool);
  expect((await getGameProfile(player,pool)).packCount).toBe(13);
});

it("level one and an inflated profile hint do not issue level grants",async()=>{
  const player=await createPlayer(pool);
  expect((await getGameProfile({...player,xp:2700},pool)).packCount).toBe(20);
  expect((await battleStats(player.id,pool)).levelPacks).toBe(0);
});

it("reapplies the additive migration twice over a legacy grant",async()=>{
  const client=await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("CREATE TEMP TABLE ledger(player_id uuid,kind text,amount int); INSERT INTO ledger VALUES(gen_random_uuid(),'grant',20)");
    const sql=readFileSync("supabase/migrations/202701030001_level_grants.sql","utf8").replaceAll("public.pack_transactions","ledger");
    await client.query(sql);
    await client.query(sql);
    expect((await client.query("SELECT amount,xp_level,level_session FROM ledger")).rows).toEqual([{amount:20,xp_level:null,level_session:null}]);
    await expect(client.query("INSERT INTO ledger VALUES(gen_random_uuid(),'grant',1,5,NULL)")).rejects.toMatchObject({code:"23514"});
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});
