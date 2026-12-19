import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import catalog from "../lib/catalog.json";

const approvedCatalogSha256 =
  "2f527f452061c19f603810bb43bece087780c1c4028237a20fcbec9be41c12d7";

describe("approved card catalog", () => {
  it("has the approved version and exactly 80 cards", () => {
    expect(catalog.version).toBe("1.5");
    expect(catalog.cards).toHaveLength(80);
  });

  it("contains each ID from C001 through C080 exactly once", () => {
    const ids = catalog.cards.map((card) => card.id);
    const expectedIds = Array.from({ length: 80 }, (_, index) =>
      `C${String(index + 1).padStart(3, "0")}`,
    );

    expect(new Set(ids).size).toBe(80);
    expect(ids).toEqual(expectedIds);
  });

  it("references known characters and uses approved rarity and data values", () => {
    const characterIds = new Set(catalog.characters.map((character) => character.id));
    const rarityIds = new Set(catalog.rarities.map((rarity) => rarity.id));

    for (const card of catalog.cards) {
      expect(characterIds.has(card.characterId), `${card.id} character`).toBe(true);
      expect(rarityIds.has(card.rarity), `${card.id} rarity`).toBe(true);
      expect(card.dataStatus, `${card.id} status`).toBe("approved");
    }
  });

  it("keeps the approved rarity chances and their total", () => {
    expect(catalog.rarities.map(({ id, dropChance }) => [id, dropChance])).toEqual([
      ["common", 50],
      ["uncommon", 25],
      ["rare", 15],
      ["epic", 8],
      ["legendary", 2],
    ]);
    expect(catalog.rarities.reduce((total, rarity) => total + rarity.dropChance, 0)).toBe(100);
  });

  it("matches the approved SHA-256 checksum", () => {
    const catalogPath = fileURLToPath(new URL("../lib/catalog.json", import.meta.url));
    const actualHash = createHash("sha256")
      .update(readFileSync(catalogPath))
      .digest("hex");

    expect(actualHash).toBe(approvedCatalogSha256);
  });
});
