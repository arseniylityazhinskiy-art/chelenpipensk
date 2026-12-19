import { rarities } from "@/lib/characters";

const FALLBACK_RARITY_COLOR = "#A5ABB8";

export function getRarityColor(rarityId: string): string {
  return rarities.find((rarity) => rarity.id === rarityId)?.color ?? FALLBACK_RARITY_COLOR;
}

export function CardRarityLabel({
  rarityId,
  label,
  suffix = "",
}: {
  rarityId: string;
  label: string;
  suffix?: string;
}) {
  return (
    <div className="rarity" style={{ color: getRarityColor(rarityId) }}>
      {label}{suffix}
    </div>
  );
}
