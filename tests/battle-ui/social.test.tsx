import {renderToStaticMarkup as render} from "react-dom/server";
import {expect,test} from "vitest";
import {Friends, Profile, RecordView} from "@/app/components/social";
import type {BattleHistoryEntry} from "@/lib/battle-client/types";

const action = () => {};
const entry:BattleHistoryEntry = {
  id:"test", status:"finished", outcome:"win_b", side:0, mode:"pvp", opponent:"Второй",
  createdAt:"2026-01-20T12:00:00Z", finishedAt:"2026-01-20T12:20:00Z",
  summary:{winner:"win_b",rounds:4,actions:11,endedBy:"timeout",hpLeft:[20,25],deaths:1}
};

test("profile keeps independent fetch failures distinct from zero and empty history",()=>{
  const pending=render(<RecordView stats={null} history={null} onOpenBattle={action}/>);
  expect(pending).toContain("Загружаем");
  expect(pending).not.toContain("0 XP");
  const partial=render(<RecordView stats={null} history={[entry]} error="Ошибка" onRetry={action} onOpenBattle={action}/>);
  expect(partial).toContain("Повторить");
  expect(partial).toContain("Техническое поражение");
  expect(partial).toContain("Второй");
  expect(partial).not.toContain("0 XP");
  const noHistory=render(<RecordView stats={{xp:72,xpToday:12,levelPacks:0,
    battles:{total:1,wins:0,losses:1,draws:0,pvp:1,pve:0,unfinished:0}}}
    history={null} error="Ошибка" onOpenBattle={action}/>);
  expect(noHistory).toContain("72 XP");
  expect(noHistory).not.toContain("Пока нет");
});

test("real friends view has no invented contacts, profile uses initials",()=>{
  expect(render(<Friends onOpenBattle={action}/>)).not.toContain("Северный Страж");
  expect(render(<Profile person={{displayName:"Первый Игрок"}}>Тест</Profile>)).toContain("ПИ");
});
