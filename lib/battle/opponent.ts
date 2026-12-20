/**
 * Серверный соперник для PvE.
 *
 * ИИ играет той же командой правил, что и игрок: три карты каталога 1.5, три
 * разных персонажа, не больше двух карт одной роли. Состав строится
 * детерминированно из seed боя, поэтому после перезагрузки восстанавливается
 * ровно тот же противник, и его нельзя «перекрутить» повторным запросом.
 *
 * Редкости подбираются по составу игрока: лёгкий бой не превращается в
 * легендарный и наоборот. Экономика, коллекция и дроп не затрагиваются — ИИ
 * берёт карты из каталога, а не из чьей-то коллекции.
 */
import { CHARACTER_BY_ID, RULES } from "./config";
import { catalogCardOf, CATALOG_CHARACTERS, CATALOG_RARITIES, type CatalogRarity } from "./catalog-cards";
import { battleCardOf } from "./catalog";
import { assertUniqueCharacters, createRng, type CardSpec } from "./engine";

export const OPPONENT_SEED_SUFFIX = ":opponent";

function shuffle<T>(items: T[], rng: () => number): T[] {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index--) {
    const swap = Math.floor(rng() * (index + 1));
    const current = copy[index] as T;
    copy[index] = copy[swap] as T;
    copy[swap] = current;
  }
  return copy;
}

function rarityOrder(rarity: CatalogRarity): number {
  return CATALOG_RARITIES.indexOf(rarity);
}

/**
 * Состав ИИ: те же правила команды, что у игрока, и те же редкости в том же
 * количестве. Один и тот же seed и состав игрока всегда дают один состав.
 */
export function opponentTeam(seed: string, playerTeam: readonly CardSpec[]): CardSpec[] {
  if (seed.length === 0) throw new Error("Состав ИИ нельзя построить без seed боя");
  if (playerTeam.length !== RULES.teamSize) {
    throw new Error(`В составе игрока ${playerTeam.length} карт, нужно ${RULES.teamSize}`);
  }

  const rarities = playerTeam
    .map((spec) => battleCardOf(spec.cardId).rarity)
    .sort((left, right) => rarityOrder(left) - rarityOrder(right));

  const rng = createRng(`${seed}${OPPONENT_SEED_SUFFIX}`);
  const candidates = shuffle([...CATALOG_CHARACTERS], rng);

  const team: CardSpec[] = [];
  const roles: Record<string, number> = {};

  for (const rarity of rarities) {
    const character = candidates.find((candidate) => {
      if (team.some((spec) => spec.characterId === candidate.id)) return false;
      const role = CHARACTER_BY_ID[candidate.id]?.role;
      if (!role) return false;
      return (roles[role] ?? 0) < RULES.maxPerRole;
    });

    if (!character) throw new Error("Не удалось собрать состав ИИ по правилам команды");

    const role = CHARACTER_BY_ID[character.id]!.role;
    roles[role] = (roles[role] ?? 0) + 1;
    team.push({ characterId: character.id, cardId: catalogCardOf(character.id, rarity).id });
  }

  assertUniqueCharacters(team);
  return team;
}
