import { formatAbility } from "@/lib/ability-copy";
import { expect, test } from "vitest";
import catalog from "@/lib/catalog.json";
import { cards, displayCard } from "@/lib/characters";
import { CARDS_V11, CARD_V11_BY_ID } from "@/lib/battle/v11/cards";

test("only C047 has a new name and only from v3", () => {
  expect(catalog.cards.filter(c => CARD_V11_BY_ID[c.id]?.name !== c.name).map(c => c.id)).toEqual(["C047"]);
  for (const rules of [1, 2] as const) expect(displayCard("C047", rules)?.name).toBe("Глоток свежести");
  expect(displayCard("C047", 3)?.name).toBe("40 лет, а я ничего не успел");
});

test("card details use v1.1 stats and abilities", () => {
  expect(cards).toHaveLength(80);
  expect(new Set(cards.map(c => c.id)).size).toBe(80);
  expect(CARDS_V11).toHaveLength(80);
  expect(CARDS_V11.flatMap(c => c.ability.steps)).toHaveLength(117);
  for (const card of cards) {
    const registered = catalog.cards.find(c => c.id === card.id)!;
    const { hp, atk, spd, ability } = CARD_V11_BY_ID[card.id];
    const { id, name, rarity, characterId, characterName } = registered;
    const identity = { id, name: id === "C047" ? "40 лет, а я ничего не успел" : name, rarity, characterId, characterName };
    expect(card).toMatchObject(identity);
    expect(CARD_V11_BY_ID[id]).toMatchObject(identity);
    expect(card.stats).toEqual({ hp, attack: Math.round(atk * 80 / 100), speed: spd });
    expect(card.ability).toMatchObject(ability);
    expect(card.ability.text).not.toBe(registered.ability.text);
  }
});

test("every displayed step keeps its effect, target, amount, cost, cooldown and order", () => {
  const targets = {enemy:"выбранному врагу", enemies:"всем врагам", ally:"союзнику или себе",
    allies:"всей команде", self:"себе"};
  const verbs = {damage:"урона",heal:"здоровья",shield:"щит",burn:"поджигает",poison:"яда",
    regen:"регенерацию",atkup:"атаку",spdup:"скорость",slow:"скорость",weaken:"атаку"};
  for (const {id,ability} of CARDS_V11) {
    const {lines,short,text,price,delay} = formatAbility(ability);
    expect(cards.find(c=>c.id===id)?.ability.text).toEqual(text);
    expect(text).not.toMatch(/ATK|SPD|HP|стак/);
    expect(price).toBe(ability.cost===1?"1 очко действия":"2 очка действия");
    expect(delay).toBe(`Перезарядка — ${ability.cooldown} хода этого бойца`);
    expect(lines).toHaveLength(ability.steps.length);
    ability.steps.forEach(({target,kind,value},i)=>{
      const line=lines[i].toLowerCase();
      const recipient = kind === "burn" ? (target==="enemy" ? "выбранного врага" : "всех врагов") : targets[target];
      expect(line,id).toContain(recipient);
      expect(line,id).toContain(verbs[kind]);
      expect(line,id).toContain(String(value));
      expect(short[i].toLowerCase()).toContain(targets[target]);
      if (kind==="damage" && target==="enemies") expect(line).toContain("одновременно");
      if (kind==="shield") expect(text).toContain("только если он сильнее");
      if (kind==="burn" || kind==="poison") expect(line).toContain("через щит и защиту");
      if (kind==="poison") expect(text).toContain("до 3 доз");
      if (!["damage","heal","shield"].includes(kind)) {
        expect(text).toContain("2 хода каждого затронутого бойца");
        expect(text).toContain("Повтор обновляет срок");
      }
    });
  }
});

test.each([
  ["C005", /всей команде скорость на 2.*Поджигает всех врагов.*получает 2/],
  ["C009", /10 урона.*Поджигает выбранного врага/],
  ["C021", /щит на 5.*скорость на 2/],
  ["C022", /щит на 5.*атаку на 2/],
  ["C043", /Снижает.*атаку.*Снижает.*скорость.*дозу яда/],
  ["C063", /Повышает.*атаку на 2/],
  ["C065", /Повышает союзнику или себе скорость на 3.*Снижает выбранному врагу скорость на 3.*следующего раунда/],
  ["C072", /щит на 10.*скорость на 3/],
  ["C073", /Повышает.*скорость на 3/],
  ["C080", /до 7 здоровья.*регенерацию.*до 3 здоровья/],
] as const)("%s ability", (id, pattern) => {
  expect(cards.find(card => card.id === id)?.ability.text).toMatch(pattern);
});
