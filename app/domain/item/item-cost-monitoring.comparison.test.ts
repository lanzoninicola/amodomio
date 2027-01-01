import { beforeEach, expect, it, vi } from "vitest";
const db = vi.hoisted(() => ({
  item: { findMany: vi.fn() }, brand: { findMany: vi.fn() }, itemComparisonFamily: { findMany: vi.fn() },
  itemCostVariationHistory: { findMany: vi.fn() }, itemCostVariation: { findMany: vi.fn() },
  supplier: { findMany: vi.fn() },
}));
vi.mock("~/lib/prisma/client.server", () => ({ default: db }));
vi.mock("~/domain/supplier/supplier.prisma.entity.server", () => ({ normalizeSupplierName: (name: string) => name }));
vi.mock("~/domain/item/item-cost-metrics.server", async (importOriginal) => ({
  ...await importOriginal<typeof import("./item-cost-metrics.server")>(), getItemAverageCostWindowDays: async () => 30,
}));
import { listItemCostHistoryTimeline, loadItemCostMonitoringPayload, loadSupplierItemCostsPayload } from "./item-cost-monitoring.server";
beforeEach(() => {
  vi.clearAllMocks();
  db.item.findMany.mockResolvedValue([]); db.brand.findMany.mockResolvedValue([]);
  db.itemComparisonFamily.findMany.mockResolvedValue([]); db.itemCostVariationHistory.findMany.mockResolvedValue([]);
  db.supplier.findMany.mockResolvedValue([]);
});
it("can query a family without selecting individual items and applies family+brand before loading histories", async () => {
  const result = await loadItemCostMonitoringPayload(new Request("https://example.test/?familyId=f&brandId=b"));
  expect(db.item.findMany).toHaveBeenCalledTimes(2);
  expect(db.item.findMany.mock.calls[1][0].where).toEqual({ active: true, archivedAt: null, comparisonFamilyId: "f", brandId: "b" });
  expect(db.item.findMany.mock.calls[1][0]).not.toHaveProperty("take");
  expect(result.filters).toMatchObject({ familyId: "f", brandId: "b" });
});
it("intersects a selected item with the family filter", async () => {
  await loadItemCostMonitoringPayload(new Request("https://example.test/?familyId=f&itemId=i"));
  expect(db.item.findMany.mock.calls[1][0].where).toMatchObject({ comparisonFamilyId: "f", id: { in: ["i"] } });
});
it("normalizes grams to family kilograms and preserves the cost date", async () => {
  db.item.findMany.mockResolvedValueOnce([]).mockResolvedValueOnce([{
    id: "i", name: "Creme", consumptionUm: "G", Brand: { name: "Marca" }, ComparisonFamily: { name: "Cremes", comparisonUnit: "KG" },
    ItemVariation: [{ isReference: true, ItemCostVariationHistory: [{ costAmount: .06, unit: "G", validFrom: new Date(), source: "purchase" }] }],
  }]);
  const result = await loadItemCostMonitoringPayload(new Request("https://example.test/?familyId=f"));
  expect(result.items[0]).toMatchObject({ brandName: "Marca", familyName: "Cremes", comparisonCost: 60, comparisonUnit: "KG" });
  expect(result.items[0].latestCost?.validFrom).toBeTruthy();
});
it("keeps family and item-name filters together in global history", async () => {
  await listItemCostHistoryTimeline({ familyId: "none", brandId: "b", item: "Creme" });
  expect(db.itemCostVariationHistory.findMany.mock.calls[0][0].where.ItemVariation.is.Item.is).toEqual({
    comparisonFamilyId: null, brandId: "b", name: { contains: "Creme", mode: "insensitive" },
  });
});
it("filters supplier history by family before deriving the item list", async () => {
  await loadSupplierItemCostsPayload(new Request("https://example.test/?supplier=Mercado&familyId=f"));
  expect(db.itemCostVariationHistory.findMany.mock.calls[0][0].where.ItemVariation.Item).toEqual({ comparisonFamilyId: "f" });
});
