import { expect, test } from "vitest";
import { craftOptions } from "@/lib/game/craft-rules";
import catalog from "@/lib/catalog.json";

test("each approved ID has one equally selectable index per card of exactly the next tier",()=>{
  const tiers=["common","uncommon","rare","epic","legendary"];
  for(const source of catalog.cards){
    const next=tiers[tiers.indexOf(source.rarity)+1];
    const choices=craftOptions(source.id);
    expect(choices).toEqual(catalog.cards.filter(c=>c.dataStatus==="approved" && c.rarity===next));
    expect(new Set(choices.map(c=>c.id)).size).toBe(next?16:0);
  }
  expect(craftOptions("C081")).toEqual([]);
});
