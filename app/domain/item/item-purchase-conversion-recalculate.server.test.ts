import { describe, expect, it, vi } from "vitest";
import { recalculatePurchaseConversionMovements } from "./item-purchase-conversion-recalculate.server";

const params = { itemId: "item", purchaseUm: "UN", consumptionUm: "KG", factor: 0.1 };
function fixture(overrides: Record<string, any> = {}) {
  const movement = {
    id: "movement", itemId: "item", itemVariationId: "variation",
    conversionFactorUsed: 0.13, newCostAtImport: 10 / 0.13,
    metadata: { rawCostAmount: 10, rawCostTotalAmount: 50, qtyEntry: 5 },
    ImportLine: { id: "line", mappedItemId: "item", costAmount: 10,
      costTotalAmount: 50, qtyEntry: 5, manualConversionFactor: null, metadata: { original: true } },
    ...overrides,
  };
  const entry = { id: "history", itemVariationId: "variation", costAmount: 10 / 0.13,
    unit: "KG", source: "import", validFrom: new Date("2026-12-01") };
  const tx = {
    stockMovement: { findMany: vi.fn().mockResolvedValue([movement]), update: vi.fn() },
    stockMovementImportBatchLine: { update: vi.fn() },
    itemCostVariationHistory: { findMany: vi.fn().mockResolvedValue([entry]), update: vi.fn() },
    itemCostVariationHistoryAudit: { create: vi.fn() },
    itemCostVariation: { updateMany: vi.fn() },
  };
  return { tx, movement, entry };
}

describe("correção do fator de compra", () => {
  it("recalcula custo do movimento, linha, histórico e custo atual vinculado, preservando a compra", async () => {
    const { tx, entry } = fixture();
    expect(await recalculatePurchaseConversionMovements(tx, params)).toBe(1);
    expect(tx.stockMovement.findMany).toHaveBeenCalledWith({
      where: { itemId: "item", deletedAt: null, movementUnit: "UN",
        newCostUnitAtImport: "KG", conversionSource: "item_purchase_factor" },
      include: { ImportLine: true },
    });
    const movementData = tx.stockMovement.update.mock.calls[0][0].data;
    expect(movementData).toEqual({
      newCostAtImport: 100, conversionFactorUsed: 0.1,
      metadata: expect.objectContaining({ rawCostAmount: 10, rawCostTotalAmount: 50, qtyEntry: 5,
        conversionCorrections: [expect.objectContaining({ previousFactor: 0.13, factor: 0.1 })] }),
    });
    expect(tx.stockMovementImportBatchLine.update).toHaveBeenCalledWith({
      where: { id: "line" }, data: { convertedCostAmount: 100, conversionFactorUsed: 0.1,
        metadata: expect.objectContaining({ original: true }) },
    });
    expect(tx.itemCostVariationHistory.update).toHaveBeenCalledWith({
      where: { id: "history" }, data: { costAmount: 100, unit: "KG" },
    });
    expect(tx.itemCostVariationHistoryAudit.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ historyRecordId: "history", costAmountBefore: entry.costAmount,
        costAmountAfter: 100, validFromBefore: entry.validFrom, validFromAfter: entry.validFrom }),
    });
    expect(tx.itemCostVariation.updateMany).toHaveBeenCalledWith({
      where: { referenceType: "stock-movement", referenceId: "movement",
        ItemVariation: { itemId: "item" }, deletedAt: null },
      data: { costAmount: 100, unit: "KG" },
    });
  });

  it("usa o fator registrado para recuperar o custo original quando não há linha ou metadados", async () => {
    const { tx } = fixture({ ImportLine: null, metadata: {} });
    await recalculatePurchaseConversionMovements(tx, params);
    expect(tx.stockMovement.update.mock.calls[0][0].data.newCostAtImport).toBeCloseTo(100);
    expect(tx.stockMovementImportBatchLine.update).not.toHaveBeenCalled();
  });

  it("preserva conversão manual da linha", async () => {
    const { tx } = fixture({ ImportLine: { manualConversionFactor: 0.2 } });
    expect(await recalculatePurchaseConversionMovements(tx, params)).toBe(0);
    expect(tx.stockMovement.update).not.toHaveBeenCalled();
    expect(tx.itemCostVariation.updateMany).not.toHaveBeenCalled();
  });

  it("não repete correções quando o fator já está atualizado", async () => {
    const { tx } = fixture({ conversionFactorUsed: 0.1 });
    expect(await recalculatePurchaseConversionMovements(tx, params)).toBe(0);
    expect(tx.stockMovement.update).not.toHaveBeenCalled();
    expect(tx.itemCostVariationHistoryAudit.create).not.toHaveBeenCalled();
  });

  it("recusa registros sem dados suficientes, permitindo rollback da transação", async () => {
    const { tx } = fixture({ ImportLine: null, metadata: {}, conversionFactorUsed: null });
    await expect(recalculatePurchaseConversionMovements(tx, params)).rejects.toThrow("custo original");
    expect(tx.stockMovement.update).not.toHaveBeenCalled();
  });

  it("propaga falhas de auditoria para reverter também a alteração do fator", async () => {
    const { tx } = fixture();
    tx.itemCostVariationHistoryAudit.create.mockRejectedValue(new Error("audit failure"));
    await expect(recalculatePurchaseConversionMovements(tx, params)).rejects.toThrow("audit failure");
  });

  it.each([0, -1, Infinity, NaN])("recusa fator inválido %s", async (factor) => {
    const { tx } = fixture();
    await expect(recalculatePurchaseConversionMovements(tx, { ...params, factor })).rejects.toThrow("maior que zero");
    expect(tx.stockMovement.findMany).not.toHaveBeenCalled();
  });
});
