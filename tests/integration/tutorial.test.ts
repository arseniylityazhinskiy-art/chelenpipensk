import {readFileSync} from "node:fs";
import {expect,it} from "vitest";
import {getPool} from "@/lib/db";
import {finishTutorial,tutorialState} from "@/lib/game/tutorial";
import {createPlayer} from "./harness/fixtures";

it("применение миграции сохраняет старые профили и различает новые", async()=>{
  const client=await getPool().connect();
  try {
    await client.query("BEGIN");
    await client.query("CREATE TEMP TABLE old_players(id int); INSERT INTO old_players VALUES (1)");
    const sql=readFileSync("supabase/migrations/202701010001_tutorial.sql","utf8");
    await client.query(sql.replaceAll("public.players","old_players"));
    await client.query("INSERT INTO old_players (id) VALUES (2)");
    expect((await client.query("SELECT tutorial_status FROM old_players ORDER BY id")).rows)
      .toEqual([{tutorial_status:"skipped"},{tutorial_status:"pending"}]);
  } finally {await client.query("ROLLBACK");client.release();}
});

it("пропуск и повтор изолированы по игроку, завершение не отменяется",async()=>{
  const pool=getPool();
  const a=await createPlayer(pool),b=await createPlayer(pool);
  expect(await tutorialState(a.id)).toEqual({pending:true,busy:false});
  await finishTutorial(a.id,"skipped");
  expect((await tutorialState(a.id)).pending).toBe(false);
  await finishTutorial(a.id,"completed");
  await finishTutorial(a.id,"skipped");
  expect((await tutorialState(b.id)).pending).toBe(true);
  const {rows}=await pool.query("SELECT tutorial_status,xp FROM players WHERE id=$1",[a.id]);
  expect(rows[0]).toEqual({tutorial_status:"completed",xp:0});
});
