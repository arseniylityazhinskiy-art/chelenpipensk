
import catalog from "./catalog.json";

export const characters = catalog.characters;

export const cards = catalog.cards;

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
