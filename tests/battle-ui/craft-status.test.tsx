import { renderToStaticMarkup as render } from "react-dom/server";
import { expect, test } from "vitest";
import { CopyCount, CraftStatus } from "@/app/components/crafting";
import { cards } from "@/lib/characters";

test.each([0,1,2,3,4,7])("collection and craft details for %i copies",quantity=>{
  const badge=render(<CopyCount quantity={quantity}/>);
  expect(badge).toContain("×"+quantity);
  expect(badge.includes("Нет в наличии")).toBe(quantity===0);
  const html=render(<CraftStatus id="C001" quantity={quantity}/>);
  expect(html).toContain("Экземпляров: "+quantity);
  expect(html).toContain(cards[1].rarityName);
  expect(html).toContain(quantity<3 ? "не хватает "+(3-quantity) : "останется "+(quantity-3));
  expect(html.includes("Перейти к обмену")).toBe(quantity>=3);
  expect(html).not.toContain("Обменять 3 копии");
});

test("legendary and stale details never offer exchange",()=>{
  expect(render(<CraftStatus id="C005" quantity={9}/>)).toContain("Максимальная редкость · обмен недоступен");
  const html=render(<CraftStatus id="C004" quantity={3} stale/>);
  expect(html).toContain("Обнови коллекцию");
  expect(html).not.toContain("Перейти к обмену");
});
