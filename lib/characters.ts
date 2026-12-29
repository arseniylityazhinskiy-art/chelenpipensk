import catalog from "./catalog.json";
import { CARD_V11_BY_ID } from "./battle/v11/cards";
import { EFFECT_TURNS, POISON_MAX_STACKS } from "./battle/v11/engine";
import type { Step, TargetKind } from "./battle/v11/types";

const targets: Record<TargetKind, string> = {
  enemy: "Выбранный враг",
  enemies: "Все живые враги",
  ally: "Выбранный союзник (можно себя)",
  allies: "Все живые союзники, включая себя",
  self: "Сам персонаж",
};

function describeStep({ kind, value, target }: Step): string {
  const who = targets[target];
  switch (kind) {
    case "damage": return `${who} — ${value} урона`;
    case "heal": return `${who} — лечение на ${value} HP`;
    case "shield": return `${who} — щит ${value} до поглощения (заменяет только меньший щит)`;
  }
  const effects = {
    burn: `горение, ${value} урона в начале хода в обход защиты и щита`,
    poison: `яд, 1 стак, ${value} ед. урона за каждый стак в начале хода в обход защиты и щита`,
    regen: `регенерация, +${value} HP в начале хода`,
    atkup: `ATK +${value}`,
    spdup: `SPD +${value}`,
    weaken: `ATK −${value}`,
    slow: `SPD −${value}`,
  };
  const repeat = kind === "poison"
    ? `повтор добавляет +1 стак (до ${POISON_MAX_STACKS} стаков) и обновляет срок`
    : "не суммируется; повтор обновляет срок";
  return `${who} — ${effects[kind]} · ${EFFECT_TURNS} собственных хода цели (${repeat})`;
}

export const characters = catalog.characters;

export const cards = catalog.cards.map(card => {
  const { hp, atk, spd, ability } = CARD_V11_BY_ID[card.id];
  return {
    ...card,
    stats: { hp, attack: atk, speed: spd },
    ability: { ...ability, text: ability.steps.map(describeStep).join(" → ") },
  };
});

export const initialCharacters = catalog.characters.map(
  (character) => character.name
);

const rarityColors: Record<string, string> = {
  common: "#A5ABB8",
  uncommon: "#55B985",
  rare: "#438FE8",
  epic: "#B65CEB",
  legendary: "#E5B33D",
};

export const rarities = catalog.rarities.map((rarity) => ({
  ...rarity,
  color: rarityColors[rarity.id],
}));
