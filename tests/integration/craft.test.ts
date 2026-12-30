import { randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";
import { getPool } from "@/lib/db";
import { craftCard } from "@/lib/game/craft";
import { craftOptions } from "@/lib/game/craft-rules";
import { getGameProfile, openPackForPlayer } from "@/lib/game/packs";
import { addCardToDeck, getPlayerDeck } from "@/lib/game/decks";
import { createBattle, joinBattle, loadBattle } from "@/lib/battle/service";
import * as session from "@/lib/auth/session";
import { POST } from "@/app/api/game/craft/route";
import catalog from "@/lib/catalog.json";
import { createPlayer, getOwnedQuantity, grantCard, setPackCount } from "./harness/fixtures";

const db = getPool();
const qty = (id:string, card="C001") => getOwnedQuantity(db,id,card);
const team = ["C001","C006","C011"];
async function roster() {
  const p = await createPlayer(db);
  for (const id of [...team,"C016","C021","C026","C031"]) {
    await grantCard(db,p.id,id,3);
    await addCardToDeck(p.id,id,db);
  }
  return p;
}

it.each(["C001","C002","C003","C004"])("%s: 4 → 1, duplicate reward, retry", async id => {
  const p = await createPlayer(db);
  const request = randomUUID();
  const reward = craftOptions(id)[15].id;
  await grantCard(db,p.id,id,4);
  await grantCard(db,p.id,reward,1);
  const result = await craftCard(p.id,id,request,db,n=>n-1);
  expect(result.rewardId).toBe(reward);
  expect(await craftCard(p.id,id,request)).toEqual({...result,replayed:true});
  expect(await qty(p.id,id)).toBe(1);
  expect(await qty(p.id,reward)).toBe(2);
  await expect(craftCard(p.id,"C006",request)).rejects.toMatchObject({code:"request-conflict"});
  expect((await db.query("SELECT spent,received FROM card_crafts WHERE player_id=$1",[p.id])).rows).toEqual([{spent:3,received:1}]);
});

it("rejects unknown, legendary and 0–2 without mixing IDs",async()=>{
  const p=await createPlayer(db);
  await grantCard(db,p.id,"C006",2);
  await grantCard(db,p.id,"C005",8);
  for (const card of ["C005","C081","invalid"]) await expect(craftCard(p.id,card,randomUUID())).rejects.toMatchObject({code:"invalid-card"});
  for (const n of [0,1,2]) {
    if(n) await grantCard(db,p.id,"C001",n);
    await expect(craftCard(p.id,"C001",randomUUID())).rejects.toMatchObject({code:"insufficient"});
    expect(await qty(p.id)).toBe(n);
  }
  expect(await qty(p.id,"C006")).toBe(2);
});

it("last three stay discovered, leave deck, block new matches, re-open via pack", async()=>{
  const p=await roster(), other=await roster();
  await setPackCount(db,p.id,9);
  await craftCard(p.id,"C001",randomUUID());
  const profile=await getGameProfile(p,db);
  expect(profile).toMatchObject({packCount:9,player:{xp:0},collection:{progress:8,uniqueCards:7,totalCards:19}});
  expect(profile.collection.cards[0]).toMatchObject({quantity:0,discovered:true});
  expect(profile.collection.cards[4].discovered).toBe(false);
  expect((await getPlayerDeck(p,db)).count).toBe(6);
  await expect(addCardToDeck(p.id,"C001")).rejects.toMatchObject({code:"not-owned"});
  for(const mode of ["pve","pvp"] as const) await expect(createBattle(p,{mode,cards:team})).rejects.toMatchObject({code:"invalid-team"});
  const match=await createBattle(other,{mode:"pvp",cards:team});
  await expect(joinBattle(p,{cards:team,sessionId:match.battle.id})).rejects.toMatchObject({code:"invalid-team"});
  await openPackForPlayer(p.id,randomUUID(),db,()=>catalog.cards[0]);
  await addCardToDeck(p.id,"C001");
  await joinBattle(p,{cards:team,sessionId:match.battle.id});
  await craftCard(other.id,"C001",randomUUID());
  expect((await loadBattle(db,other.id,match.battle.id)).battle.teams.a[0].cardId).toBe("C001");
});

it("invalidates only a pending challenge when its fighter is spent",async()=>{
  const p=await roster();
  const match=await createBattle(p,{mode:"pvp",cards:team});
  await craftCard(p.id,"C001",randomUUID());
  expect((await loadBattle(db,p.id,match.battle.id)).battle.status).toBe("abandoned");
});

it.each([true,false])("concurrent craft attempts, same key %s",async same=>{
  const p=await roster();
  const id=randomUUID();
  const results=await Promise.allSettled([craftCard(p.id,"C001",id),craftCard(p.id,"C001",same?id:randomUUID())]);
  expect(results.filter(r=>r.status==="fulfilled")).toHaveLength(same?2:1);
  expect(await qty(p.id)).toBe(0);
  expect((await db.query("SELECT * FROM card_crafts WHERE player_id=$1",[p.id])).rowCount).toBe(1);
});

it("concurrent pack opening and craft → exact stock",async()=>{
  const p=await roster();
  await setPackCount(db,p.id,1);
  await Promise.all([openPackForPlayer(p.id,randomUUID(),db,()=>catalog.cards[0]),craftCard(p.id,"C001",randomUUID())]);
  expect(await qty(p.id)).toBe(1);
});
it("rollback restores inventory, pending challenge and deck",async()=>{
  const p=await roster();
  const {battle}=await createBattle(p,{mode:"pvp",cards:team});
  await expect(craftCard(p.id,"C001",randomUUID(),db,()=>{throw Error("draw failed");})).rejects.toThrow("draw failed");
  expect(await qty(p.id)).toBe(3);
  expect((await getPlayerDeck(p,db)).count).toBe(7);
  expect((await loadBattle(db,p.id,battle.id)).battle.status).toBe("waiting");
});
it("rejects cross-origin, anonymous and forged outcomes",async()=>{
  const req=(origin="http://localhost:3000")=>new Request("http://localhost:3000/api/game/craft",{
    method:"POST",headers:{origin,"Content-Type":"application/json"},
    body:JSON.stringify({cardId:"C001",requestId:randomUUID(),rewardId:"C005"}),
  });
  const auth=vi.spyOn(session,"getCurrentPlayer").mockResolvedValue(null);
  vi.stubEnv("TELEGRAM_BOT_TOKEN",randomUUID());
  try {
    expect((await POST(req("https://invalid.example"))).status).toBe(403);
    expect((await POST(req())).status).toBe(401);
    auth.mockResolvedValue(await createPlayer(db));
    expect((await POST(req())).status).toBe(400);
  } finally {auth.mockRestore();vi.unstubAllEnvs();}
});

it("first deck creation cannot race the last three copies into a playable slot",async()=>{
  const p=await createPlayer(db);
  await grantCard(db,p.id,"C001",3);
  const [exchange]=await Promise.allSettled([craftCard(p.id,"C001",randomUUID()), addCardToDeck(p.id,"C001")]);
  if (exchange.status === "rejected") throw exchange.reason;
  expect((await db.query(`SELECT FROM player_deck_cards c JOIN player_decks d ON c.deck_id=d.id WHERE d.player_id=$1`,[p.id])).rowCount).toBe(0);
});
