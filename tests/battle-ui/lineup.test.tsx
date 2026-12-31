import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { cards } from "@/lib/characters";
import { TeamPicker } from "@/app/components/battle/team-picker";
import { DeckEditor } from "@/app/components/battle/deck-editor";

const members = cards.filter(c=>["C005","C008","C011"].includes(c.id));
const deck = { count:3, minimumSize:6, maximumSize:10, isReady:false, cards:members };
const noop = () => {};

function picker(minimum:number, selected=members) {
  return renderToStaticMarkup(<TeamPicker title="Бой" subtitle="" deck={deck} loading={false}
    error={null} selected={selected} busy={false} actionError={null} confirmLabel="Подтвердить"
    deckMinimum={minimum} onToggle={noop} onCancel={noop} onConfirm={noop} onReload={noop} onOpenDeck={noop}/>);
}

test("three owned cards are sufficient only for the PvE gate",()=>{
  const pve=picker(3);
  expect(pve).toContain("3/3");
  expect(pve.match(/aria-pressed="true"/g)).toHaveLength(3);
  expect(pve).not.toMatch(/<button[^>]+disabled[^>]*>Подтвердить/);
  for (const html of [picker(6),picker(3,members.slice(0,2)),picker(3,[members[0],members[1],cards[20]])]) {
    expect(html).toMatch(/<button[^>]+disabled[^>]*>Подтвердить/);
  }
});

test("deck editor keeps quantity separate from availability and respects rarity limits",()=>{
  const html=renderToStaticMarkup(<DeckEditor onCollection={noop} onChange={noop} onBattle={noop}
    deck={{...deck,cards:members.map((c,i)=>({...c,position:i+1})),
      collection:[members[0],cards[9],cards[12]].map(c=>({...c,quantity:2})).concat([{...cards[15],quantity:0}])}}/>);
  expect(html).toContain("×2");
  expect(html).not.toContain(cards[15].name);
  expect(html.match(/Свободное место/g)).toHaveLength(7);
  expect(html.match(/data-card="C005"/g)).toHaveLength(1);
  expect(html.match(/aria-label="Удалить из колоды:/g)).toHaveLength(3);
  expect(html).toMatch(/<button[^>]+disabled[^>]*>Лимит редкости/);
  expect(html).toContain(">+ Добавить</button>");
  expect(html).toContain(`aria-label="Здоровье: ${members[0].stats.hp}"`);
  expect(html).toContain(`aria-label="Атака: ${members[0].stats.attack}"`);
  expect(html).toContain(`aria-label="Скорость: ${members[0].stats.speed}"`);
});
