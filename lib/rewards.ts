
import catalog from "./catalog.json";

// Случайно выбирает редкость и карточку этой редкости
export function drawRandomCard() {
  const rarities = catalog.rarities;
  const cards = catalog.cards;

  const totalChance = rarities.reduce(
    (sum, rarity) => sum + rarity.dropChance,
    0
  );

  if (totalChance <= 0) return null;

  // Определяем выпавшую редкость
  let roll = Math.random() * totalChance;

  const selectedRarity = rarities.find(rarity => {
    roll -= rarity.dropChance;
    return roll < 0;
  });

  if (!selectedRarity) return null;

  // Выбираем случайную карточку этой редкости
  const matchingCards = cards.filter(
    card => card.rarity === selectedRarity.id
  );

  if (matchingCards.length === 0) return null;

  const randomIndex = Math.floor(
    Math.random() * matchingCards.length
  );

  return matchingCards[randomIndex];
}
