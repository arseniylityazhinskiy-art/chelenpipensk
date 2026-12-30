import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { cards, rarities } from "@/lib/characters";
import { catalogSlots, CollectionCatalog } from "@/app/components/collection-catalog";

function render(quantity:number,stale=false) {
  return renderToStaticMarkup(<CollectionCatalog gridClass="grid" stock={[{id:"C005",quantity}]}
    stale={stale} onFilter={()=>{}} renderCard={card=><button key={card.id}>{card.name}</button>}/>);
}

test("empty album outputs 80 backs without identity, image URLs, statistics or actions",()=>{
  const html=render(0);
  expect(html.match(/Закрытая карта/g)).toHaveLength(80);
  expect(html).not.toMatch(/C\d{3}|<button|<img|data-card|webp|title=|HP|ATK|SPD/);
  for (const card of cards) {
    expect(html).not.toContain(card.characterName);
    expect(html).not.toContain(card.name);
  }
  for (const rarity of rarities) expect(catalogSlots([],"",rarity.id,"asc")).toHaveLength(16);
});

test("only positive stock unlocks a slot and its search terms and portrait",()=>{
  const known=cards[4], unknown=cards[0];
  const stock=[{id:known.id,quantity:2}];
  expect(catalogSlots(stock,unknown.name,"","asc")).toHaveLength(0);
  expect(catalogSlots(stock,known.characterName,"","asc")).toHaveLength(1);
  expect(catalogSlots(stock,"","","quantity")[0].quantity).toBe(2);
  expect(catalogSlots(stock,"","","desc")[0].card.rarity).toBe("legendary");
  const html=render(2);
  expect(html.match(/Закрытая карта/g)).toHaveLength(79);
  expect(html).toContain(known.name);
  expect(html).not.toContain(unknown.id);
  expect(render(0)).not.toContain(known.name);
  expect(render(2,true)).toContain(known.name);
  expect(render(2,true)).not.toContain("Закрытая карта");
});

test("spent cards remain searchable and distinct from never obtained cards",()=>{
  const stock=[{id:"C001",quantity:0,discovered:true},{id:"C002",quantity:0,discovered:false}];
  expect(catalogSlots(stock,cards[0].name,"","asc","missing")).toHaveLength(1);
  expect(catalogSlots(stock,cards[1].name,"","asc")).toHaveLength(0);
  expect(catalogSlots(stock,"","","asc","locked")).toHaveLength(79);
  expect(catalogSlots(stock,"","","asc","known")).toHaveLength(1);
});
