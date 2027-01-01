import catalog from "./catalog.json";
import { basicDamage, cardsForRules, CURRENT_RULES, type RulesVersion } from "./battle/v11/cards";
import { formatAbility } from "./ability-copy";

export const characters = catalog.characters;

function displayCards(rules: RulesVersion) {
  return catalog.cards.map(card => {
    const { name, hp, atk, spd, ability } = cardsForRules(rules)[card.id];
    return {
      ...card, name,
      stats: { hp, attack: basicDamage(atk, rules), speed: spd },
      ability: { ...ability, text: formatAbility(ability).text },
    };
  });
}
export const cards = displayCards(CURRENT_RULES);
const v2Cards = displayCards(2);
const displayIndex = {
  1: new Map(displayCards(1).map(c => [c.id, c])),
  2: new Map(v2Cards.map(c => [c.id, c])),
  3: new Map(cards.map(c => [c.id, c])),
};

export function displayCard(id: string, rules: RulesVersion = CURRENT_RULES) {
  return displayIndex[rules].get(id);
}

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
