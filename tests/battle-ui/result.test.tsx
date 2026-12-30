import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { BattleResult } from "@/app/components/battle/battle-result";
import { localView, resultExample } from "@/app/components/preview/local-match";
import type { BattleView, BattleStats } from "@/lib/battle-client/types";
import { finishedView } from "../battle-client/fixtures";

function report(view:BattleView, demo=false, stats:BattleStats|null=null) {
  return renderToStaticMarkup(<BattleResult view={view} demo={demo} stats={stats} busy={false}
    onAgain={()=>{}} onHub={()=>{}} onHome={()=>{}}/>);
}

test.each([["win","Победа"],["loss","Поражение"],["draw","Ничья"]] as const)(
  "demo %s is an engine result without XP", (outcome,title)=>{
    const view=localView(resultExample(outcome));
    expect(view.status).toBe("finished");
    const html=report(view,true);
    expect(html).toContain(title);
    expect(html).not.toContain("XP");
    expect(html).toContain("Раундов: "+view.summary!.rounds);
    for (const f of outcome==="loss"?view.teams.b:view.teams.a) expect(html).toContain(f.cardId+"-art.webp");
  });

test("a result is relative to the player and never assumes an XP award",()=>{
  const view=finishedView({reward:null});
  expect(report(view)).toContain("Победа");
  const other={...view,you:{playerId:"b",side:1 as const}};
  expect(report(other)).toContain("Поражение");
  expect(report(other)).not.toContain("XP");
  expect(report({...other,reward:{kind:"xp",amount:4,xp:81}})).toContain("+4 XP");
  expect(report(finishedView(),true)).not.toContain("XP");
});

test("the daily cap is separate from the actual award",()=>{
  const stats={xp:777,xpToday:300,dailyCap:300,battles:{wins:0,losses:0,draws:0,total:0,pve:0,pvp:0,unfinished:0}};
  const html=report(finishedView({reward:null}),false,stats);
  expect(html).toContain("Лимит достигнут");
  expect(html).not.toContain("+30 XP");
  expect(report(finishedView(),false,stats)).not.toContain("Лимит достигнут");
});

test("technical finish, cancellation and expiry use only confirmed reasons",()=>{
  const view=finishedView({reward:null});
  view.summary!.endedBy="timeout";
  expect(report(view)).toContain("Техническая победа");
  expect(report({...view,outcome:"win_b"})).toContain("Техническое поражение");
  for (const status of ["abandoned","expired"] as const) {
    const html=report(finishedView({status,outcome:null,summary:null}));
    expect(html).toContain(status==="abandoned"?"Бой отменён":"Время истекло");
    expect(html).not.toContain("XP");
    expect(html).not.toContain("сдался");
  }
});

test("показывает только подтверждённые наборы независимо от XP", () => {
  const view = finishedView({ reward: null });
  expect(report(view)).not.toContain("data-pack-reward");
  expect(report({...view, packReward: 0})).toContain("Без наборов");
  expect(report({...view, packReward: 1})).toContain("+1 набор");
  expect(report({...view, packReward: 2})).toContain("+2 набора");
});
