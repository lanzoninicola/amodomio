vi.mock("./weekly-selling-price-review.server", () => ({
  loadWeeklySellingPriceReview: vi.fn().mockResolvedValue([]),
}));
import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  db: {
    stockMovement: { findMany: vi.fn() },
    itemCostSheet: { findMany: vi.fn() },
  },
  graph: vi.fn(),
}));
vi.mock("~/lib/prisma/client.server", () => ({ default: mocks.db }));
vi.mock("~/domain/costs/cost-impact-graph.server", () => ({
  buildCostImpactGraphForItem: mocks.graph,
}));
import {
  loadWeeklyCostReview,
  summarizeWeeklyPurchases,
  weeklyCostPeriod,
} from "./weekly-cost-review.server";
import { loadWeeklySellingPriceReview } from "./weekly-selling-price-review.server";
const now = new Date("2026-12-28T11:00:00Z");
function purchase(cost: number, at = "2026-12-22T12:00:00Z", variation = "v1") {
  return {
    itemId: "i1",
    itemVariationId: variation,
    newCostAtImport: cost,
    newCostUnitAtImport: "KG",
    movementAt: new Date(at),
    appliedAt: new Date(at),
    Item: {
      id: "i1",
      name: "Farinha",
      consumptionUm: "G",
      purchaseUm: "KG",
      purchaseToConsumptionFactor: 1000,
      ItemPurchaseConversion: [],
    },
  };
}
describe("weekly purchase trends", () => {
  beforeEach(() => vi.clearAllMocks());
  it("uses completed Monday-to-Monday weeks in Sao Paulo, including year boundaries", () => {
    expect(weeklyCostPeriod(now).start.toISOString()).toBe(
      "2026-12-21T03:00:00.000Z"
    );
    expect(
      weeklyCostPeriod(new Date("2026-12-28T02:59:59Z")).end.toISOString()
    ).toBe("2026-12-21T03:00:00.000Z");
    expect(
      weeklyCostPeriod(new Date("2027-01-04T11:00:00Z")).start.toISOString()
    ).toBe("2026-12-28T03:00:00.000Z");
  });
  it("normalizes units and compares last known costs at each cutoff", () => {
    const result = summarizeWeeklyPurchases(
      [purchase(10, "2026-12-10T12:00:00Z"), purchase(12), purchase(14)],
      now
    );
    expect(result.items[0]).toMatchObject({
      baselineAverage: 0.01,
      recentSamples: 2,
      baselineSamples: 1,
      status: "rise",
    });
    expect(result.items[0].recentAverage).toBeCloseTo(0.014);
    expect(result.items[0].changePercent).toBeCloseTo(40);
  });
  it("does not compare distinct variations or invent a baseline", () => {
    expect(
      summarizeWeeklyPurchases(
        [purchase(10, "2026-12-10T12:00:00Z"), purchase(15, undefined, "v2")],
        now
      )
        .items.map((item) => item.status)
        .sort()
    ).toEqual(["no-baseline", "stable"]);
  });
  it("excludes future, zero, invalid conversion and excluded samples", () => {
    const result = summarizeWeeklyPurchases(
      [
        purchase(0),
        { ...purchase(9), newCostUnitAtImport: "CAIXA" },
        { ...purchase(10), metadata: { excludeFromMetrics: true } },
        purchase(99, "2026-12-28T03:00:00Z"),
      ],
      now
    );
    expect(result.excludedSamples).toBe(3);
    expect(result.items[0].changePercent).toBeNull();
  });
  it.each([
    [10.5, "rise"],
    [9.5, "drop"],
    [10.49, "stable"],
  ])("classifies the 5 percent boundary (%s)", (cost, status) => {
    expect(
      summarizeWeeklyPurchases(
        [purchase(10, "2026-12-10T12:00:00Z"), purchase(cost)],
        now
      ).items[0].status
    ).toBe(status);
  });
  it("uses appliedAt only for missing purchase dates", () => {
    expect(
      summarizeWeeklyPurchases([{ ...purchase(10), movementAt: null }], now)
        .items[0].recentSamples
    ).toBe(1);
  });
  it("carries forward an old purchase across weeks without new purchases", () => {
    const item = summarizeWeeklyPurchases(
      [purchase(117.45, "2026-09-01T12:00:00Z")],
      now
    ).items[0];
    expect(item).toMatchObject({
      recentAverage: 0.11745,
      baselineAverage: 0.11745,
      monthlyReferenceCost: 0.11745,
      recentSamples: 0,
      changePercent: 0,
      monthlyChangePercent: 0,
      status: "stable",
      carriedForward: true,
      lastPurchaseAt: "2026-09-01T12:00:00.000Z",
    });
  });
  it("shows a monthly rise even when the last purchase was before this week", () => {
    const item = summarizeWeeklyPurchases(
      [
        purchase(10, "2026-10-01T12:00:00Z"),
        purchase(12, "2026-12-10T12:00:00Z"),
      ],
      now
    ).items[0];
    expect(item.changePercent).toBe(0);
    expect(item.monthlyChangePercent).toBeCloseTo(20);
    expect(item).toMatchObject({
      status: "rise",
      carriedForward: true,
      weeklyStatus: "stable",
      monthlyStatus: "rise",
    });
  });
  it("keeps weekly and monthly trends independent, including opposite directions", () => {
    const item = summarizeWeeklyPurchases(
      [
        purchase(10, "2026-10-01T12:00:00Z"),
        purchase(15, "2026-12-10T12:00:00Z"),
        purchase(12),
      ],
      now
    ).items[0];
    expect(item.changePercent).toBeCloseTo(-20);
    expect(item.monthlyChangePercent).toBeCloseTo(20);
    expect(item.weeklyStatus).toBe("drop");
    expect(item.monthlyStatus).toBe("rise");
  });
  it("does not use later, invalid or excluded purchases for historical snapshots", () => {
    const item = summarizeWeeklyPurchases(
      [
        purchase(10, "2026-10-01T12:00:00Z"),
        purchase(12),
        {
          ...purchase(100, "2026-12-24T12:00:00Z"),
          metadata: { excludeFromMetrics: true },
        },
        purchase(99, "2026-12-28T03:00:00Z"),
        purchase(0, "2026-12-25T12:00:00Z"),
      ],
      now
    ).items[0];
    expect(item.recentAverage).toBeCloseTo(0.012);
    expect(item.monthlyReferenceCost).toBeCloseTo(0.01);
    expect(item.lastPurchaseAt).toBe("2026-12-22T12:00:00.000Z");
  });
  it("uses movement date order rather than input order", () => {
    const item = summarizeWeeklyPurchases(
      [
        purchase(14, "2026-12-24T12:00:00Z"),
        purchase(10, "2026-10-01T12:00:00Z"),
        purchase(12),
      ],
      now
    ).items[0];
    expect(item.recentAverage).toBeCloseTo(0.014);
  });
  it("clamps the previous month reference at month end", () => {
    expect(
      weeklyCostPeriod(
        new Date("2025-04-01T12:00:00Z")
      ).monthReference.toISOString()
    ).toBe("2025-02-28T03:00:00.000Z");
  });
  it("queries imported live entries and attaches existing impact links", async () => {
    mocks.db.stockMovement.findMany.mockResolvedValue([
      purchase(10, "2026-12-10T12:00:00Z"),
      purchase(12),
    ]);
    mocks.graph.mockResolvedValue({
      affectedItemCostSheetIds: ["s1"],
      affectedMenuItemIds: ["m1"],
    });
    mocks.db.itemCostSheet.findMany.mockResolvedValue([
      {
        id: "s1",
        name: "Pizza",
        itemId: "pizza",
        itemVariationId: "grande",
        baseItemCostSheetId: null,
        Item: {
          ItemSellingChannelItem: [{ itemSellingChannelId: "cardapio" }],
          ItemSellingInfo: {
            ItemGroup: {
              ProductLine: {
                ProductLineSellingChannel: [
                  { itemSellingChannelId: "cardapio" },
                ],
              },
            },
          },
        },
      },
    ]);
    const report = await loadWeeklyCostReview(now);
    expect(
      mocks.db.stockMovement.findMany.mock.calls[0][0].where
    ).toMatchObject({
      deletedAt: null,
      direction: "entry",
      movementType: "import",
      ItemVariation: { deletedAt: null },
    });
    expect(
      mocks.db.stockMovement.findMany.mock.calls[0][0].where.OR[0].movementAt
    ).toEqual({ lt: weeklyCostPeriod(now).end });
    expect(report.summary).toEqual({
      rises: 1,
      drops: 0,
      affectedSheets: 1,
      affectedProducts: 1,
    });
  });
  it("excludes stable ingredients and cost changes without a published active sheet", async () => {
    mocks.db.stockMovement.findMany.mockResolvedValue([
      purchase(10, "2026-12-10T12:00:00Z"),
      purchase(12),
      { ...purchase(10, "2026-12-10T12:00:00Z"), itemId: "stable" },
      { ...purchase(10), itemId: "stable" },
    ]);
    mocks.graph.mockResolvedValue({
      affectedItemCostSheetIds: ["hidden"],
      affectedMenuItemIds: ["old-menu"],
    });
    mocks.db.itemCostSheet.findMany.mockResolvedValue([]);
    const report = await loadWeeklyCostReview(now);
    expect(report.items).toEqual([]);
    expect(report.summary).toEqual({
      rises: 0,
      drops: 0,
      affectedSheets: 0,
      affectedProducts: 0,
    });
    expect(mocks.graph).toHaveBeenCalledTimes(1);
    expect(mocks.graph).toHaveBeenCalledWith(mocks.db, "i1", {
      activeSheetsOnly: true,
    });
    expect(loadWeeklySellingPriceReview).toHaveBeenCalledWith([], []);
  });
  it("keeps only published affected sheets, including active variations of a base sheet", async () => {
    mocks.db.stockMovement.findMany.mockResolvedValue([
      purchase(10, "2026-12-10T12:00:00Z"),
      purchase(12),
    ]);
    mocks.graph.mockResolvedValue({
      affectedItemCostSheetIds: ["root", "offline"],
      affectedMenuItemIds: ["hidden-menu"],
    });
    const item = (channels: string[]) => ({
      ItemSellingChannelItem: channels.map((id) => ({
        itemSellingChannelId: id,
      })),
      ItemSellingInfo: {
        ItemGroup: {
          ProductLine: {
            ProductLineSellingChannel: [{ itemSellingChannelId: "cardapio" }],
          },
        },
      },
    });
    mocks.db.itemCostSheet.findMany.mockResolvedValue([
      {
        id: "large",
        name: "Pizza grande",
        itemId: "pizza",
        itemVariationId: "v-large",
        baseItemCostSheetId: "root",
        Item: item(["cardapio", "aiqfome"]),
      },
      {
        id: "offline",
        name: "Fora de venda",
        itemId: "offline-item",
        itemVariationId: "v",
        baseItemCostSheetId: null,
        Item: item(["aiqfome"]),
      },
    ]);
    const correctPrice = { itemId: "pizza", itemVariationId: "v-large" };
    vi.mocked(loadWeeklySellingPriceReview).mockResolvedValueOnce([
      correctPrice,
      { itemId: "pizza", itemVariationId: "unaffected-variation" },
      { itemId: "offline-item", itemVariationId: "v" },
    ] as never);
    const report = await loadWeeklyCostReview(now);
    expect(report.items[0].affectedPrices).toEqual([correctPrice]);
    expect(report.items[0].affectedSheets).toEqual([
      { id: "large", name: "Pizza grande", itemId: "pizza" },
    ]);
    expect(report.items[0].affectedMenuItemIds).toEqual(["pizza"]);
    expect(report.summary).toMatchObject({
      rises: 1,
      affectedSheets: 1,
      affectedProducts: 1,
    });
    expect(loadWeeklySellingPriceReview).toHaveBeenCalledWith(
      ["pizza"],
      [expect.objectContaining({ id: "large", channelIds: ["cardapio"] })]
    );
  });
});
