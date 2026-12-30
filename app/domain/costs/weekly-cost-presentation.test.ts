import { expect, it } from "vitest";
import {
  DEFAULT_WEEKLY_COST_FILTERS,
  weeklyCostPriceKeys,
  weeklyCostPriceOptions,
  weeklyCostAffectedPrices,
  filterWeeklyCostPrices,
  summarizeWeeklyAffectedProducts,
  type WeeklyCostPrice,
} from "./weekly-cost-presentation";
const price = (overrides: Partial<WeeklyCostPrice> = {}) =>
  ({
    itemId: "pizza",
    itemName: "Pizza",
    channelName: "Cardápio",
    variationName: "Tamanho Média",
    status: "ok",
    ...overrides,
  } as WeeklyCostPrice);
it("defaults to rises, Cardápio and medium even if those options have no data", () => {
  expect(DEFAULT_WEEKLY_COST_FILTERS).toEqual({
    status: "rise",
    channel: "cardapio",
    size: "medio",
  });
  const rows = [
    price({ channelName: "Aiqfome", variationName: "Tamanho Família" }),
  ];
  expect(weeklyCostPriceOptions(rows).channels).toContainEqual({
    value: "cardapio",
    label: "Cardápio",
  });
  expect(weeklyCostPriceOptions(rows).sizes).toContainEqual({
    value: "medio",
    label: "Médio",
  });
  expect(filterWeeklyCostPrices(rows, "cardapio", "medio")).toEqual([]);
});
it.each(["Tamanho Média", "Médio", "Média", "pizza-medium", "base"])(
  "normalizes medium sizes (%s)",
  (variationName) => {
    expect(weeklyCostPriceKeys(price({ variationName })).size).toBe("medio");
  }
);
it("combines channel and size filters without dropping products whose current margin is adequate", () => {
  const medium = price();
  const rows = [
    medium,
    price({ channelName: "Aiqfome" }),
    price({ variationName: "Grande" }),
  ];
  expect(filterWeeklyCostPrices(rows, "cardapio", "medio")).toEqual([medium]);
  expect(filterWeeklyCostPrices(rows, "all", "medio")).toHaveLength(2);
  expect(filterWeeklyCostPrices(rows, "all", "all")).toHaveLength(3);
});
it("uses the exact persisted association rather than unrelated products or sizes", () => {
  const rows = [price(), price({ itemId: "another" })];
  const item = {
    affectedSheets: [{ itemId: "another" }],
    affectedPrices: [rows[0]],
  };
  expect(weeklyCostAffectedPrices(item, rows)).toEqual([rows[0]]);
  expect(
    weeklyCostAffectedPrices({ ...item, affectedPrices: [] }, rows)
  ).toEqual([]);
});
it("can display older snapshots from the item IDs already saved with their sheets", () => {
  const rows = [price(), price({ itemId: "another" })];
  expect(
    weeklyCostAffectedPrices({ affectedSheets: [{ itemId: "pizza" }] }, rows)
  ).toEqual([rows[0]]);
});

it("counts unique products and avoids duplicating size/channel combinations in the dashboard", () => {
  const rows = [
    price({
      itemId: "a",
      currentPrice: 50,
      recommendedPrice: 60,
      marginPercent: 10,
      targetMarginPercent: 15,
    }),
    price({
      itemId: "a",
      channelName: "Aiqfome",
      currentPrice: 70,
      recommendedPrice: 80,
      marginPercent: 12,
      targetMarginPercent: 15,
    }),
    price({
      itemId: "b",
      currentPrice: 50,
      recommendedPrice: 49.999,
      marginPercent: 15,
      targetMarginPercent: 15,
    }),
    price({
      itemId: "c",
      currentPrice: 50,
      recommendedPrice: null,
      marginPercent: null,
      targetMarginPercent: 15,
    }),
  ];
  expect(summarizeWeeklyAffectedProducts(rows)).toEqual({
    products: 3,
    belowTarget: 1,
    priceChanges: 1,
  });
  expect(summarizeWeeklyAffectedProducts([])).toEqual({
    products: 0,
    belowTarget: 0,
    priceChanges: 0,
  });
});
