import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  stockMovementImportBatchLine: {
    findMany: vi.fn(),
    updateMany: vi.fn(),
    update: vi.fn(),
    count: vi.fn(),
  },
  item: { findUnique: vi.fn() },
  itemCostVariation: { findMany: vi.fn() },
  itemCostVariationHistory: { findMany: vi.fn() },
}));
vi.mock("~/lib/prisma/client.server", () => ({ default: db }));
vi.mock("~/domain/item/item-variation.prisma.entity.server", () => ({ itemVariationPrismaEntity: {} }));
vi.mock("~/domain/item/item-cost-variation.prisma.entity.server", () => ({ itemCostVariationPrismaEntity: {} }));

import {
  mapBatchLinesToItem,
  refreshStockMovementImportBatchMappings,
} from "./stock-movement-import.server";

beforeEach(() => {
  vi.resetAllMocks();
  db.stockMovementImportBatchLine.updateMany.mockResolvedValue({ count: 36 });
  db.stockMovementImportBatchLine.count.mockResolvedValue(0);
  db.item.findUnique.mockResolvedValue({ id: "item", name: "Item" });
  db.itemCostVariation.findMany.mockResolvedValue([]);
  db.itemCostVariationHistory.findMany.mockResolvedValue([]);
});

describe("already applied stock import lines", () => {
  it("repairs applied statuses when opening a batch even without pending mappings", async () => {
    await refreshStockMovementImportBatchMappings("batch");
    expect(db.stockMovementImportBatchLine.updateMany).toHaveBeenCalledWith({
      where: {
        batchId: "batch",
        appliedAt: { not: null },
        StockMovements: { some: { importBatchId: "batch", deletedAt: null } },
        OR: [{ status: { not: "imported" } }, { rolledBackAt: { not: null } }],
      },
      data: { status: "imported", rolledBackAt: null, errorCode: null, errorMessage: null },
    });
    expect(db.stockMovementImportBatchLine.updateMany.mock.invocationCallOrder[0])
      .toBeLessThan(db.stockMovementImportBatchLine.count.mock.invocationCallOrder[0]);
  });

  it("rejects remapping an applied line before changing its mapping or status", async () => {
    db.stockMovementImportBatchLine.findMany.mockResolvedValue([
      { id: "line", appliedAt: new Date(), status: "imported" },
    ]);
    await expect(mapBatchLinesToItem({ batchId: "batch", lineId: "line", itemId: "item" }))
      .rejects.toThrow("Linha já importada não pode ser remapeada");
    expect(db.stockMovementImportBatchLine.update).not.toHaveBeenCalled();
  });
});
