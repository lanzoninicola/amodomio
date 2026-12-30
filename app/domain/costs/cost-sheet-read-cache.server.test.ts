import { describe, expect, it, vi } from "vitest";
import { createCostSheetReadCache } from "./cost-sheet-read-cache.server";
describe("cost verification request cache", () => {
  it("shares concurrent identical reads and reloads them on the next request", async () => {
    const findMany = vi.fn().mockResolvedValue([1]);
    const db = { item: { findMany } };
    const cached = createCostSheetReadCache(db);
    const query = { where: { id: "ingredient" } };
    await Promise.all([cached.item.findMany(query), cached.item.findMany(query)]);
    expect(findMany).toHaveBeenCalledTimes(1);
    findMany.mockResolvedValue([2]);
    expect(await createCostSheetReadCache(db).item.findMany(query)).toEqual([2]);
    expect(findMany).toHaveBeenCalledTimes(2);
  });
  it("keeps variations and projections separate and never caches writes", async () => {
    const findFirst = vi.fn().mockResolvedValue({});
    const update = vi.fn().mockResolvedValue({});
    const cached = createCostSheetReadCache({ itemVariation: { findFirst, update } });
    await cached.itemVariation.findFirst({ where: { variationId: "small" } });
    await cached.itemVariation.findFirst({ where: { variationId: "large" } });
    await cached.itemVariation.findFirst({ where: { variationId: "small" }, select: { id: true } });
    expect(findFirst).toHaveBeenCalledTimes(3);
    await cached.itemVariation.update({ where: { id: "a" }, data: {} });
    await cached.itemVariation.update({ where: { id: "a" }, data: {} });
    expect(update).toHaveBeenCalledTimes(2);
  });
});
