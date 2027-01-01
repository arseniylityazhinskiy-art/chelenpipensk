import catalog from "./catalog.json";
import { basicDamage, ORIGINAL_BY_ID, CARD_V11_BY_ID, type RulesVersion } from "./battle/v11/cards";
import { formatAbility } from "./ability-copy";

export const characters = catalog.characters;

function displayCards(rules: RulesVersion) {
  return catalog.cards.map(card => {
    const { hp, atk, spd, ability } = (rules === 1 ? ORIGINAL_BY_ID : CARD_V11_BY_ID)[card.id];
    return {
      ...card,
      stats: { hp, attack: basicDamage(atk, rules), speed: spd },
      ability: { ...ability, text: formatAbility(ability).text },
    };
  });
}
export const cards = displayCards(2);
export const originalCards = displayCards(1);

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
