import { createElement } from "react";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { CardRarityLabel, getRarityColor } from "@/app/components/card-rarity-label";

describe("shared rarity display", () => {
  it("uses the catalog rarity ID palette for the uncommon label", () => {
    expect(getRarityColor("uncommon")).toBe("#55B985");
    expect(renderToStaticMarkup(createElement(CardRarityLabel, { rarityId: "uncommon", label: "uncommon" })))
      .toContain("style=\"color:#55B985\"");
  });
});
