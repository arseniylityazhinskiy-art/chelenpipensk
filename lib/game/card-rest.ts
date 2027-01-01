export function restDuration(rarity: string) {
  if (rarity === "epic" || rarity === "legendary") return 2;
  return rarity === "rare" ? 1 : 0;
}

export function restLabel(turns = 0) {
  return turns > 0 ? `Отдых: ${turns} ${turns === 1 ? "бой" : "боя"}` : "";
}
