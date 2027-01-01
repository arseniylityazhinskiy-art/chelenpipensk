import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { AbilityCard } from "@/app/components/ability-card";
import { GameHome } from "@/app/components/game-menu";
import { CARDS_V11 } from "@/lib/battle/v11/cards";

test("backs list actual actions and never render an unknown card", () => {
  for (const card of CARDS_V11) {
    const html = renderToStaticMarkup(<AbilityCard id={card.id} reverse/>);
    expect(html.match(/<li>/g)).toHaveLength(card.ability.steps.length);
    expect(html).toContain(`Перезарядка — ${card.ability.cooldown} хода этого бойца`);
    expect(html).not.toContain("-art.webp");
  }
  expect(renderToStaticMarkup(<AbilityCard id="C999"/>)).toBe("");
});

test.each([undefined,0,1,42,123456789])("wallet count %s", packCount => {
  const html = renderToStaticMarkup(<GameHome onOpen={()=>{}} packCount={packCount}/>);
  if (packCount) {
    expect(html).toContain("Неоткрытых наборов: " + packCount);
    expect(html).toContain(`>${packCount}</span>`);
  } else expect(html).not.toContain("Неоткрытых наборов");
});

test.each([1,2,3] as const)("battle help uses the pinned rules %i", rules => {
  const html = renderToStaticMarkup(<AbilityCard id="C006" rules={rules} reverse/>);
  expect(html.match(/<li>/g)).toHaveLength(rules === 3 ? 2 : 1);
  const front = renderToStaticMarkup(<AbilityCard id="C005" rules={rules}/>);
  expect(front).toContain("Здоровье " + ({1:35,2:42,3:34})[rules]);
});
