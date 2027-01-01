import { expect, it } from "vitest";
import { opponents } from "@/lib/battle/opponents";
import { getPool } from "@/lib/db";
import { CATALOG_VERSION, createPlayer } from "./harness/fixtures";

const pool = getPool();

async function game(a:string,b:string|null,outcome:string|null,status="finished",timeout=false) {
  const team = JSON.stringify(["C001","C006","C011"].map(cardId=>({cardId})));
  const r = await pool.query(`INSERT INTO public.battle_sessions
    (mode,status,catalog_version,player_a,player_b,team_a,team_b,seed,outcome,finished_at,expires_at,result)
    VALUES ($1,$2,$3,$4,$5,$6,$7,repeat('a',64),$8,
      CASE WHEN $2 IN ('waiting','active') THEN NULL ELSE now() END,now()+interval '1 hour',$9)
    RETURNING id`,[b || status==="waiting"?"pvp":"pve",status,CATALOG_VERSION,a,b,team,
      status==="waiting"?null:team,outcome,timeout?{endedBy:"timeout",actions:8,rounds:2}:null]);
  return r.rows[0].id;
}

it("counts only mutual finished PvP from either side and scopes every detail",async()=>{
  const a=await createPlayer(pool,"A"), b=await createPlayer(pool,"B"), c=await createPlayer(pool,"C");
  await pool.query("UPDATE players SET xp=2755 WHERE id=$1",[b.id]);
  const key=await game(a.id,b.id,"win_b","finished",true);
  await game(b.id,a.id,"win_a");
  await game(b.id,a.id,"draw");
  await game(a.id,null,"win_a");
  await game(a.id,c.id,null,"abandoned");
  await game(a.id,c.id,null,"expired");
  await game(a.id,c.id,null,"active");
  await game(b.id,null,null,"waiting");
  const foreign=await game(c.id,b.id,"win_a");
  const list=await opponents(pool,a.id,0,null);
  expect(list).toEqual({more:false,rivals:[{name:"B",level:10,match:expect.any(String),last:expect.any(Date),
    total:3,wins:0,losses:2,draws:1}]});
  expect(await opponents(pool,b.id,0,null)).toMatchObject({rivals:[
    {name:"C"},{name:"A",wins:2,losses:0,draws:1}]});
  expect(await opponents(pool,a.id,0,foreign)).toEqual({more:false,meetings:[]});
  for(const [id,result] of [[a.id,"loss"],[b.id,"win"]]) {
    const data=await opponents(pool,id,0,key);
    expect(data).toMatchObject({meetings:[{result:"draw"},{result},{id:key,result,technical:true,actions:8,rounds:2}]});
    for(const value of [a.id,b.id,a.telegramId,b.telegramId,"username","avatar","seed","2755","xp"])
      expect(JSON.stringify(data)).not.toContain(value);
  }
});

it("bounds both pages independently",async()=>{
  const a=await createPlayer(pool), b=await createPlayer(pool);
  for(let i=0;i<10;i++){
    await game(a.id,(await createPlayer(pool)).id,"draw");
    await game(a.id,b.id,"win_a");
  }
  const key=await game(a.id,b.id,"draw");
  for(const match of [null,key]){
    const first=await opponents(pool,a.id,0,match);
    const next=await opponents(pool,a.id,1,match);
    expect(first.more).toBe(true);
    expect(next.more).toBe(false);
    expect("meetings" in first?first.meetings:first.rivals).toHaveLength(10);
    expect("meetings" in next?next.meetings:next.rivals).toHaveLength(1);
  }
});
