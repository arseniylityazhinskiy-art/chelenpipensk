import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { CardFace } from "@/app/components/card-face";
import { FighterCard } from "@/app/components/battle/fighter-card";
import { localView } from "@/app/components/preview/local-match";
import { createBattle, applyAction } from "@/lib/battle/v11/engine";
import { cards } from "@/lib/characters";

test("each registered face resolves its own art, shared frame, ability and stats", () => {
  const groups = new Map<string, Set<string>>();
  for (const card of cards) {
    const group = groups.get(card.characterId) ?? new Set<string>();
    group.add(card.rarity);
    groups.set(card.characterId, group);
    for (const mode of ["mini","detail","portrait"] as const) {
      const html = renderToStaticMarkup(<CardFace id={card.id} mode={mode} />);
      expect(html).toContain(`/card-lab-assets/${card.id}-art.webp`);
      expect(html).toContain(`/card-lab-assets/${card.rarity}-frame.webp`);
      if (mode === "portrait") {
        expect(html).not.toContain("HP");
        continue;
      }
      expect(html.replaceAll("&#x27;", "'")).toContain(card.name);
      expect(html).toContain(`HP ${card.stats.hp}`);
      expect(html).toContain(`ATK ${card.stats.attack}`);
      expect(html).toContain(`SPD ${card.stats.speed}`);
      if (mode === "detail") {
        expect(html).toContain(card.characterName);
        expect(html).toContain(`${card.ability.category}　${card.ability.cost} ОД　КД ${card.ability.cooldown}`);
      }
    }
  }
  expect(groups.size).toBe(16);
  for (const group of groups.values()) expect(group.size).toBe(5);
});

test("battle portraits keep the chosen target and live values after an engine action", () => {
  const state = createBattle({seed:"test",teamA:["C001","C006","C011"],teamB:["C016","C021","C026"]});
  const turn = localView(state).turn!;
  const target = turn.targets.enemy[0];
  applyAction(state,turn.actorUid,{kind:"attack",target});
  const view = localView(state);
  const fighter = [...view.teams.a,...view.teams.b].find(f => f.uid === target)!;
  expect(fighter.hp).toBeLessThan(fighter.maxHp);
  const html = renderToStaticMarkup(<FighterCard fighter={{...fighter,spd:17,shield:6}} targetable chosen onSelect={() => {}} />);
  expect(html).toContain(`${fighter.cardId}-art.webp`);
  expect(html).toContain(`aria-valuenow="${fighter.hp}"`);
  expect(html).toContain('aria-pressed="true"');
  expect(html).toContain("SPD 17");
  expect(html).toContain('aria-label="Щит: 6"');
  expect(html).toContain('data-tone="shield"');
});
