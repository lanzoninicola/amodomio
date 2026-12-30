import { describe, expect, it } from "vitest";
import {
  ingredientRisesByMenuItem,
  profitabilityStatus,
  recommendedMenuPrice,
  simulatedMenuMargin,
  compareProfitabilitySizes,
  type ProfitabilityVariation,
} from "./menu-profitability";
const variation: ProfitabilityVariation = {
  variationId: "medium",
  name: "Médio",
  sizeKey: "pizza-medium",
  price: 100,
  profitAmount: 15,
  profitPerc: 15,
  baseCostAmount: 20,
  variableRate: 65,
  targetMargin: 18,
  recommendedPrice: null,
};

describe("menu profitability", () => {
  it("recovers the target margin including DNA and marketplace rates, rounded up to cents", () => {
    const price = recommendedMenuPrice(20, 65, 18)!;
    expect(price).toBe(117.65);
    expect(simulatedMenuMargin(variation, price)).toBeGreaterThanOrEqual(18);
    expect(simulatedMenuMargin(variation, 100)).toBe(15);
  });
  it("does not suggest a price for impossible targets or invalid costs", () => {
    expect(recommendedMenuPrice(20, 82, 18)).toBeNull();
    expect(recommendedMenuPrice(-1, 60, 18)).toBeNull();
    expect(recommendedMenuPrice(NaN, 60, 18)).toBeNull();
    expect(simulatedMenuMargin(variation, 0)).toBeNull();
    expect(
      simulatedMenuMargin({ ...variation, baseCostAmount: null }, 100)
    ).toBeNull();
  });
  it("requires every variation to have data before marking the item healthy", () => {
    expect(profitabilityStatus([])).toBe("missing");
    expect(profitabilityStatus([variation])).toBe("raise");
    expect(profitabilityStatus([{ ...variation, profitPerc: 18 }])).toBe(
      "healthy"
    );
    expect(profitabilityStatus([{ ...variation, profitPerc: null }])).toBe(
      "missing"
    );
    expect(
      profitabilityStatus([{ ...variation, profitPerc: 20, price: 0 }])
    ).toBe("missing");
  });
  it("orders sizes independently of price update date", () => {
    const sizes = [
      "pizza-bigger",
      "pizza-medium",
      "pizza-individual",
      "pizza-small",
    ];
    expect(
      sizes
        .map((sizeKey) => ({ ...variation, sizeKey }))
        .sort(compareProfitabilitySizes)
        .map((row) => row.sizeKey)
    ).toEqual([
      "pizza-individual",
      "pizza-small",
      "pizza-medium",
      "pizza-bigger",
    ]);
  });
  it("links only saved affected products in the selected channel, deduplicating ingredient variations", () => {
    const ingredient = {
      itemId: "nutella",
      name: "Nutella",
      changePercent: 12,
      monthlyChangePercent: 8,
      affectedPrices: [
        { itemId: "pizza", channelKey: "cardapio" },
        { itemId: "pizza", channelKey: "cardapio" },
        { itemId: "other", channelKey: "aifome" },
      ],
    };
    expect(
      ingredientRisesByMenuItem([ingredient, ingredient], "cardapio", [
        "pizza",
        "other",
      ])
    ).toEqual({
      pizza: [
        {
          id: "nutella",
          name: "Nutella",
          changePercent: 12,
          comparison: "week",
        },
      ],
    });
    expect(
      ingredientRisesByMenuItem([ingredient], "aifome", ["pizza"])
    ).toEqual({});
  });
  it("keeps monthly rises when weekly cost fell and ignores legacy snapshots without reliable links", () => {
    const ingredient = {
      itemId: "nutella",
      name: "Nutella",
      changePercent: -2,
      monthlyChangePercent: 10,
      affectedPrices: [{ itemId: "pizza", channelKey: "cardapio" }],
    };
    expect(
      ingredientRisesByMenuItem([ingredient], "cardapio", ["pizza"]).pizza[0]
    ).toMatchObject({ changePercent: 10, comparison: "month" });
    expect(
      ingredientRisesByMenuItem(
        [{ ...ingredient, affectedPrices: undefined }],
        "cardapio",
        ["pizza"]
      )
    ).toEqual({});
    expect(
      ingredientRisesByMenuItem(
        [{ ...ingredient, monthlyChangePercent: -3 }],
        "cardapio",
        ["pizza"]
      )
    ).toEqual({});
  });
});
