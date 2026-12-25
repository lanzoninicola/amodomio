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
  it("normalizes units and compares simple averages in disjoint windows", () => {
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
    expect(result.items[0].recentAverage).toBeCloseTo(0.013);
    expect(result.items[0].changePercent).toBeCloseTo(30);
  });
  it("does not compare distinct variations or invent a baseline", () => {
    expect(
      summarizeWeeklyPurchases(
        [purchase(10, "2026-12-10T12:00:00Z"), purchase(15, undefined, "v2")],
        now
      )
        .items.map((item) => item.status)
        .sort()
    ).toEqual(["no-baseline", "no-purchases"]);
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
      { id: "s1", name: "Pizza" },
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
    expect(report.summary).toEqual({
      rises: 1,
      drops: 0,
      affectedSheets: 1,
      affectedProducts: 1,
    });
  });
});
