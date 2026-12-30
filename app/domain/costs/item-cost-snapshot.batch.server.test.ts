import { beforeEach, describe, expect, it, vi } from "vitest";
const setting = vi.hoisted(() => vi.fn());
vi.mock("~/lib/prisma/client.server", () => ({ default: { setting: { findFirst: setting } } }));
import { resolveItemCostSnapshot, resolveItemCostSnapshots } from "./item-cost-snapshot.server";
const now = new Date("2026-12-27T12:00:00Z");
const measurement = { id: "ingredient", purchaseUm: "CX", consumptionUm: "KG", purchaseToConsumptionFactor: 10 };
const current = { costAmount: 100, unit: "CX", validFrom: now, createdAt: now };
function fixture() {
  const variations = [
    { id: "reference", itemId: "ingredient", variationId: "reference-size", Item: measurement, ItemCostVariation: current, ItemCostVariationHistory: [], Variation: null },
    { id: "exact", itemId: "ingredient", variationId: "size", Item: measurement, ItemCostVariation: null, ItemCostVariationHistory: [{ ...current, costAmount: 200 }], Variation: null },
    { id: "no-history", itemId: "ingredient", variationId: "empty-size", Item: measurement, ItemCostVariation: null, ItemCostVariationHistory: [], Variation: null },
  ];
  return {
    setting: { findFirst: setting },
    itemVariation: {
      findMany: vi.fn(async () => variations),
      findFirst: vi.fn(async ({ where }: any) => variations.find(v => v.itemId === where.itemId && (!where.variationId || where.variationId === v.variationId))),
    },
  };
}
beforeEach(() => setting.mockReset().mockResolvedValue({ value: "30" }));
describe("batch item cost snapshots", () => {
  it("preserves exact variation, history fallback, missing variation and reference selection", async () => {
    const db = fixture();
    const requests = ["size", "empty-size", "missing", null].map(variationId => ({ itemId: "ingredient", variationId }));
    requests.push({ itemId: "unknown", variationId: null });
    const batch = await resolveItemCostSnapshots({ db, requests, now });
    expect(db.itemVariation.findMany).toHaveBeenCalledTimes(1);
    expect(setting).toHaveBeenCalledTimes(1);
    expect(db.itemVariation.findFirst).not.toHaveBeenCalled();
    for (const request of requests) {
      expect(batch.get(`${request.itemId}:${request.variationId || ""}`)).toEqual(await resolveItemCostSnapshot({ db, ...request, now }));
    }
    expect(batch.get("ingredient:size")?.avgUnitCostAmount).toBe(20);
    expect(batch.get("ingredient:empty-size")?.itemVariationId).toBe("reference");
    expect(batch.get("unknown:")?.itemVariationId).toBeNull();
  });
  it("does not query an empty batch", async () => {
    const db = fixture();
    expect(await resolveItemCostSnapshots({ db, requests: [] })).toEqual(new Map());
    expect(setting).not.toHaveBeenCalled();
    expect(db.itemVariation.findMany).not.toHaveBeenCalled();
  });
});
