import {randomUUID} from "node:crypto";
import {readFileSync} from "node:fs";
import {it, expect, vi} from "vitest";
import {getPool} from "@/lib/db";
import {addCardToDeck, removeCardFromDeck, getPlayerDeck} from "@/lib/game/decks";
import {getGameProfile} from "@/lib/game/packs";
import {craftCard} from "@/lib/game/craft";
import {invitationInfo, createBattle, joinBattle, submitMove, loadBattle, resignBattle} from "@/lib/battle/service";
import {createPlayer,grantCard} from "./harness/fixtures";

const pool = getPool();
const high = ["C005","C009","C013"], low = ["C001","C017","C021"];
async function setup() {
  const player = await createPlayer(pool);
  for (const id of [...high,...low,"C026"]) {
    await grantCard(pool,player.id,id,3);
    await addCardToDeck(player.id,id,pool);
  }
  return player;
}
type Player = Awaited<ReturnType<typeof setup>>;
const start = (p:Player, cards=high, mode:"pvp"|"pve"="pve") => createBattle(p,{cards,mode},pool);
async function rest(p:Player) {
  const cards = (await getGameProfile(p,pool)).collection.cards;
  return [...high,...low].map(id=>cards.find(c=>c.id===id)?.restRemaining);
}
const fresh=[0,0,0,0,0,0], spent=[2,2,1,0,0,0];
async function finish(id:string,players:Player[],race=false) {
  let {battle}=await loadBattle(pool,players[0].id,id);
  for(let n=0;battle.turn && n<200;n++) {
    const turn=battle.turn;
    const input={turn:battle.turnNo,requestId:randomUUID(),action:{kind:"pass"}};
    const send=()=>submitMove(players[turn.side],id,input,pool);
    const results=await Promise.allSettled(race?[send(),send()]:[send()]);
    const ok=results.find(r=>r.status==="fulfilled");
    if (!ok) throw Error(JSON.stringify(results));
    battle=ok.value.battle;
  }
  expect(battle.status).toBe("finished");
  return battle;
}

it("shared rest after a PvP draw, duplicate moves, PvE recovery and zero-stock craft",async()=>{
  const a=await setup(), b=await setup();
  const {battle:{id}}=await start(a,high,"pvp");
  await joinBattle(b,{cards:high,sessionId:id},pool);
  expect((await finish(id,[a,b],true)).outcome).toBe("draw");
  await Promise.all([loadBattle(pool,a.id,id),loadBattle(pool,b.id,id)]);
  expect(await rest(a)).toEqual(spent);
  expect(await rest(b)).toEqual(spent);
  await expect(start(a)).rejects.toMatchObject({code:"invalid-team"});
  await expect(start(a,high,"pvp")).rejects.toMatchObject({code:"invalid-team"});
  await removeCardFromDeck(a.id,high[0],pool);
  await addCardToDeck(a.id,high[0],pool);
  await craftCard(a.id,high[1],randomUUID(),pool);
  expect(await rest(a)).toEqual(spent);
  await grantCard(pool,a.id,high[1],4);
  await addCardToDeck(a.id,high[1],pool);
  expect((await getPlayerDeck(a,pool)).cards.find(c=>c.id===high[1])?.restRemaining).toBe(2);
  await finish((await start(a,low)).battle.id,[a]);
  expect(await rest(a)).toEqual([1,1,0,0,0,0]);
  await expect(start(a)).rejects.toMatchObject({code:"invalid-team"});
  await finish((await start(a,low)).battle.id,[a]);
  expect(await rest(a)).toEqual(fresh);
  expect(await rest(b)).toEqual(spent);
  await finish((await start(a)).battle.id,[a]);
  expect(await rest(a)).toEqual(spent);
},60000);

it("active surrender affects only the forfeiter, waiting cancellation and expiry do not recover",async()=>{
  const a=await setup(), b=await setup();
  const id=(await start(a,high,"pvp")).battle.id;
  await joinBattle(b,{cards:high,sessionId:id},pool);
  const replies=await Promise.allSettled([resignBattle(a,id),resignBattle(a,id)]);
  expect(replies.filter(r=>r.status==="fulfilled")).toHaveLength(1);
  expect(await rest(a)).toEqual(spent);
  expect(await rest(b)).toEqual(fresh);
  await resignBattle(a,(await start(a,low,"pvp")).battle.id);
  await resignBattle(a,(await start(a,low)).battle.id);
  const expired=(await start(a,low)).battle.id;
  await pool.query("UPDATE battle_sessions SET created_at=now()-interval '1 hour',expires_at=now()-interval '1 second' WHERE id=$1",[expired]);
  expect((await loadBattle(pool,a.id,expired)).battle.status).toBe("expired");
  expect(await rest(a)).toEqual(spent);
  const waiting=(await start(b,high,"pvp")).battle.id;
  await expect(joinBattle(a,{cards:high,sessionId:waiting})).rejects.toMatchObject({code:"invalid-team"});
  await expect(joinBattle(a,{cards:high})).rejects.toMatchObject({code:"invalid-team"});
  await resignBattle(b,waiting);
  expect(await rest(b)).toEqual(fresh);
});

it("technical loser only, neither side recovers",async()=>{
  const a=await setup(),b=await setup();
  const id=(await start(a,high,"pvp")).battle.id;
  const {battle}=await joinBattle(b,{cards:high,sessionId:id});
  await pool.query("UPDATE player_collection SET rest_remaining=2 WHERE player_id IN ($1,$2) AND card_id='C026'",[a.id,b.id]);
  const clock=vi.spyOn(Date,"now").mockReturnValue(battle.clock!.deadline+360000);
  try {
    const end=(await loadBattle(pool,a.id,id)).battle;
    expect(end.summary?.endedBy).toBe("timeout");
    expect(await rest(a)).toEqual(end.outcome==="win_a"?fresh:spent);
    expect(await rest(b)).toEqual(end.outcome==="win_b"?fresh:spent);
    expect((await pool.query("SELECT count(*)::int AS n FROM player_collection WHERE player_id IN ($1,$2) AND rest_remaining=2 AND card_id='C026'",[a.id,b.id])).rows[0].n).toBe(2);
  } finally {clock.mockRestore();}
});

it("grandfathers active and waiting games but validates the waiting host on both join paths",async()=>{
  const a=await setup(),b=await setup();
  const legacy=async(id:string)=>pool.query("UPDATE battle_sessions SET uses_card_rest=false WHERE id=$1",[id]);
  const active=(await start(a)).battle.id;
  await legacy(active);
  await finish(active,[a]);
  expect(await rest(a)).toEqual(fresh);
  const pending=(await start(a,high,"pvp")).battle.id;
  await legacy(pending);
  await joinBattle(b,{cards:high,sessionId:pending});
  await resignBattle(a,pending);
  expect(await rest(a)).toEqual(fresh);
  const stale=(await start(a,high,"pvp")).battle.id;
  await legacy(stale);
  await pool.query("UPDATE player_collection SET rest_remaining=1 WHERE player_id=$1 AND card_id='C005'",[a.id]);
  await expect(joinBattle(b,{cards:low})).rejects.toMatchObject({code:"no-waiting-battle"});
  await expect(joinBattle(b,{cards:low,sessionId:stale})).rejects.toMatchObject({code:"not-found"});
  expect(await rest(a)).toEqual([1,0,0,0,0,0]);
});

it("additive migration preserves legacy rows on repeated application",async()=>{
  const c=await pool.connect();
  try {
    await c.query("BEGIN; CREATE TEMP TABLE inv(quantity int); CREATE TEMP TABLE matches(status text); INSERT INTO inv VALUES (7); INSERT INTO matches VALUES ('active'),('waiting')");
    const sql=readFileSync("supabase/migrations/202701020001_card_rest.sql","utf8")
      .replaceAll("public.player_collection","inv").replaceAll("public.battle_sessions","matches");
    await c.query(sql);await c.query(sql);
    expect((await c.query("SELECT rules_version FROM matches")).rows.map(r=>r.rules_version)).toEqual([1,1]);
    expect((await c.query("SELECT * FROM inv")).rows).toEqual([{quantity:7,rest_remaining:0}]);
    expect((await c.query("SELECT uses_card_rest FROM matches")).rows.map(r=>r.uses_card_rest)).toEqual([false,false]);
  } finally {await c.query("ROLLBACK");c.release();}
});

it("pins rules on new PvE, PvP and waiting legacy matches through join and reload",async()=>{
  const a=await setup(), b=await setup();
  const cpu=await start(a);
  expect(cpu.battle.rules).toBe(3);
  expect(cpu.battle.teams.a[0]).toMatchObject({maxHp:34,ability:{cooldown:3}});
  await finish(cpu.battle.id,[a]);
  const host=await setup();
  const waiting=(await start(host,high,"pvp")).battle;
  expect(waiting).toMatchObject({rules:3});
  expect(waiting.teams.a[0]).toMatchObject({maxHp:34,atk:6,ability:{cooldown:3}});
  await pool.query("UPDATE battle_sessions SET rules_version=1,uses_card_rest=false WHERE id=$1",[waiting.id]);
  expect((await loadBattle(pool,host.id,waiting.id)).battle.teams.a[0]).toMatchObject({maxHp:35,atk:9,ability:{cooldown:4}});
  const joined=await joinBattle(b,{cards:high,sessionId:waiting.id},pool);
  expect(joined.battle.rules).toBe(1);
  for(const side of [joined.battle.teams.a,joined.battle.teams.b])
    expect(side[0]).toMatchObject({maxHp:35,atk:9,ability:{cooldown:4}});
  const final=await finish(waiting.id,[host,b]);
  expect(final.round).toBe(20);
  expect((await loadBattle(pool,host.id,waiting.id)).battle.log).toEqual(final.log);
  const next=await start(host,high,"pvp");
  const current=await joinBattle(b,{cards:high,sessionId:next.battle.id},pool);
  for(const side of [current.battle.teams.a,current.battle.teams.b])
    expect(side[0]).toMatchObject({maxHp:34,atk:6,ability:{cooldown:3}});
},60000);

it("upgrades v1/v2 rows in place twice, preserves privileges and rejects unknown rules",async()=>{
  const c=await pool.connect();
  try {
    await c.query("BEGIN");
    await c.query(`CREATE TEMP TABLE legacy_matches (
      rules_version smallint NOT NULL DEFAULT 1 CONSTRAINT battle_sessions_rules_version_check CHECK (rules_version IN (1,2)),
      status text, journal jsonb);
      INSERT INTO legacy_matches VALUES (1,'active','[1]'),(2,'waiting','[]'),(2,'finished','[2]')`);
    const read=async()=> (await c.query("SELECT * FROM legacy_matches ORDER BY status")).rows;
    const acl=async()=> (await c.query("SELECT relowner,relacl FROM pg_class WHERE oid='legacy_matches'::regclass")).rows;
    const rows=await read(), grants=await acl();
    const sql=readFileSync("supabase/migrations/202701040001_rules_v3.sql","utf8")
      .replaceAll("public.battle_sessions","legacy_matches");
    await c.query(sql);
    await c.query(sql);
    expect(await read()).toEqual(rows);
    expect(await acl()).toEqual(grants);
    expect((await c.query("INSERT INTO legacy_matches(rules_version) VALUES (DEFAULT),(3) RETURNING rules_version")).rows)
      .toEqual([{rules_version:1},{rules_version:3}]);
    await expect(c.query("INSERT INTO legacy_matches(rules_version) VALUES (4)")).rejects.toMatchObject({code:"23514"});
  } finally {await c.query("ROLLBACK");c.release();}
});

it("pins v2 invites through rollout and keeps v3 readable during a creation rollback",async()=>{
  const a=await setup(), b=await setup();
  try {
    vi.stubEnv("BATTLE_NEW_RULES","2");
    const waiting=(await createBattle(a,{mode:"pvp",cards:high,isPrivate:true},pool)).battle;
    expect(waiting.rules).toBe(2);
    expect(await invitationInfo(b,waiting.id,pool)).toEqual({state:"open",rules:2});
    expect(await invitationInfo(a,waiting.id,pool)).toEqual({state:"own"});
    vi.stubEnv("BATTLE_NEW_RULES","3");
    const joined=await joinBattle(b,{cards:high,sessionId:waiting.id},pool);
    for(const side of [joined.battle.teams.a,joined.battle.teams.b])
      expect(side[0]).toMatchObject({maxHp:42,atk:7,ability:{cooldown:3}});
    const finished=await finish(waiting.id,[a,b]);
    expect((await loadBattle(pool,b.id,waiting.id)).battle).toMatchObject({rules:2,log:finished.log});
    const newer=(await start(a,low,"pvp")).battle;
    expect(newer.rules).toBe(3);
    vi.stubEnv("BATTLE_NEW_RULES","2");
    expect((await joinBattle(b,{cards:low,sessionId:newer.id},pool)).battle.rules).toBe(3);
    expect((await loadBattle(pool,a.id,newer.id)).battle.rules).toBe(3);
    const end=await finish(newer.id,[a,b]);
    expect((await loadBattle(pool,b.id,newer.id)).battle.log).toEqual(end.log);
  } finally {vi.unstubAllEnvs();}
},60000);
