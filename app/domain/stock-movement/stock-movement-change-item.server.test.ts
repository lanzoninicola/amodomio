import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => {
  const model = () => ({
    findUnique: vi.fn(),
    findFirst: vi.fn(),
    findMany: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    upsert: vi.fn(),
    delete: vi.fn(),
  });
  const db: any = {
    stockMovement: model(),
    stockMovementImportBatchLine: model(),
    item: model(),
    itemCostVariation: model(),
    itemCostVariationHistory: model(),
    itemImportAlias: model(),
    $transaction: vi.fn(),
  };
  return db;
});

vi.mock("~/lib/prisma/client.server", () => ({ default: db }));
vi.mock("~/domain/item/item-variation.prisma.entity.server", () => ({
  itemVariationPrismaEntity: {
    findPrimaryVariationForItem: vi.fn(async () => ({ id: "new-var" })),
  },
}));
vi.mock("~/domain/costs/cost-impact-pipeline.server", () => ({
  runCostImpactPipelineForItemChange: vi.fn(),
}));
vi.mock("./stock-movement-import.server", () => ({
  SOURCE_SYSTEM: "saipos",
  ALIAS_SOURCE_TYPE: "entrada_nf",
  resolveTargetUnit: () => "KG",
  resolveConversionForLine: vi.fn(),
}));

import { changeStockMovementItem } from "./stock-movement-change-item.server";

beforeEach(() => {
  vi.clearAllMocks();
  db.$transaction.mockImplementation((run: any) => run(db));
  db.stockMovement.findUnique.mockResolvedValue({
    id: "mov",
    itemId: "old",
    itemVariationId: "old-var",
    movementType: "import",
    movementAt: new Date("2026-12-23"),
    deletedAt: new Date(),
    newCostAtImport: 115.5,
    newCostUnitAtImport: "KG",
    lastCostAtImport: 100,
    lastCostUnitAtImport: "KG",
    metadata: { deletedReason: "import_removed" },
    ImportLine: {
      id: "line",
      ingredientName: "Queijo",
      ingredientNameNormalized: "QUEIJO",
    },
  });
  db.item.findUnique.mockResolvedValue({ id: "new", name: "Novo" });
  db.itemCostVariation.findUnique.mockImplementation(async ({ where }: any) =>
    where.itemVariationId === "old-var" ? { referenceId: "mov" } : null
  );
  db.itemCostVariationHistory.findMany.mockResolvedValue([
    { id: "h", metadata: { hideFromItemHistory: true } },
  ]);
  db.stockMovement.findFirst.mockResolvedValue(null);
});

describe("changeStockMovementItem", () => {
  it("restores on the new item and never writes to the import", async () => {
    await changeStockMovementItem({ movementId: "mov", itemId: "new" });

    const data = db.stockMovement.update.mock.calls[0][0].data;
    expect(data).toMatchObject({
      itemId: "new",
      itemVariationId: "new-var",
      deletedAt: null,
      metadata: { detachedFromImport: true },
    });
    expect(data.metadata.deletedReason).toBeUndefined();
    expect(db.itemCostVariationHistory.update.mock.calls[0][0].data).toMatchObject(
      { itemVariationId: "new-var", metadata: {} }
    );
    expect(db.itemCostVariation.update.mock.calls[0][0]).toMatchObject({
      where: { itemVariationId: "old-var" },
      data: { costAmount: 100 },
    });
    expect(db.itemCostVariation.upsert.mock.calls[0][0].update).toMatchObject({
      costAmount: 115.5,
      referenceId: "mov",
    });
    expect(db.stockMovementImportBatchLine.update).not.toHaveBeenCalled();
  });

  it("points the alias to the new item when asked", async () => {
    await changeStockMovementItem({
      movementId: "mov",
      itemId: "new",
      rememberItem: true,
    });

    expect(db.itemImportAlias.upsert.mock.calls[0][0].update).toMatchObject({
      itemId: "new",
    });
  });

  it("rejects the same item", async () => {
    await expect(
      changeStockMovementItem({ movementId: "mov", itemId: "old" })
    ).rejects.toThrow("já pertence");
  });
});
