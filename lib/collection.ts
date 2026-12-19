
export type OwnedCard = {
  cardId: string;
  quantity: number;
};

const STORAGE_KEY = "chelenpipensk_collection_v1";

// Получить коллекцию игрока
export function getCollection(): OwnedCard[] {
  if (typeof window === "undefined") return [];

  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (!saved) return [];

    const parsed: unknown = JSON.parse(saved);

    if (!Array.isArray(parsed)) return [];

    return parsed.filter(
      (item): item is OwnedCard =>
        typeof item?.cardId === "string" &&
        typeof item?.quantity === "number" &&
        Number.isInteger(item.quantity) &&
        item.quantity > 0
    );
  } catch {
    return [];
  }
}

// Сохранить коллекцию игрока
export function saveCollection(collection: OwnedCard[]): void {
  if (typeof window === "undefined") return;

  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(collection));
  } catch {
    // Local demo storage may be disabled; rendering must remain usable.
  }
}

// Добавить карточку в коллекцию
export function addCardToCollection(cardId: string): void {
  const collection = getCollection();

  const existingCard = collection.find(
    (card) => card.cardId === cardId
  );

  if (existingCard) {
    existingCard.quantity += 1;
  } else {
    collection.push({
      cardId,
      quantity: 1,
    });
  }

  saveCollection(collection);
}
