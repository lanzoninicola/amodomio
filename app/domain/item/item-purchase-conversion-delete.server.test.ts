import { describe, expect, it, vi } from "vitest";
import { deletePurchaseConversion, inspectPurchaseConversionRemoval } from "./item-purchase-conversion-delete.server";

function fixture(options: {
  used?: boolean; manual?: boolean; pending?: number; costs?: number; defaultUnit?: string;
  consumptionUm?: string; targetFactor?: number; targetActive?: boolean;
} = {}) {
  const item = { consumptionUm: options.consumptionUm || "KG", purchaseUm: options.defaultUnit || "UN130" };
  const source = { id: "source", itemId: "item", purchaseUm: "UN", factor: 0.13 };
  const target = { id: "target", itemId: "item", purchaseUm: "UN130", factor: options.targetFactor ?? 0.1 };
  const line = { id: "line", mappedItemId: "item", costAmount: 10, costTotalAmount: 50,
    qtyEntry: 5, unitEntry: "UN", qtyConsumption: null, unitConsumption: null,
    movementUnit: "UN", manualConversionFactor: options.manual ? 0.2 : null, metadata: {}, rawData: { unit: "UN" } };
  const movement = { id: "movement", itemId: "item", quantityAmount: 5, quantityUnit: "UN",
    movementUnit: "UN", conversionSource: "item_purchase_factor", conversionFactorUsed: 0.13,
    newCostAtImport: 10 / 0.13, newCostUnitAtImport: "KG", deletedAt: null,
    metadata: { rawCostAmount: 10, rawCostTotalAmount: 50 }, ImportLine: line };
  const entry = { id: "history", itemVariationId: "variation", costAmount: 10 / 0.13,
    unit: "KG", source: "import", validFrom: new Date("2026-12-01") };
  const tx = {
    item: { findUnique: vi.fn().mockResolvedValue(item), update: vi.fn() },
    itemPurchaseConversion: {
      findUnique: vi.fn().mockImplementation(async ({ where }) => where.id
        ? (where.id === source.id ? source : null)
        : (where.itemId_purchaseUm.itemId === "item" && where.itemId_purchaseUm.purchaseUm === target.purchaseUm ? target : null)),
      delete: vi.fn(),
    },
    measurementUnit: { findUnique: vi.fn().mockResolvedValue({ active: options.targetActive !== false }) },
    itemUnit: { deleteMany: vi.fn() },
    stockMovement: {
      findMany: vi.fn().mockImplementation(async ({ where }) => {
        if (!options.used) return [];
        if (where.movementUnit && where.movementUnit !== movement.movementUnit) return [];
        if (where.id && !where.id.in.includes(movement.id)) return [];
        return [structuredClone(movement)];
      }),
      update: vi.fn().mockImplementation(async ({ data }) => Object.assign(movement, data)),
    },
    stockMovementImportBatchLine: {
      count: vi.fn().mockResolvedValue(options.pending || 0),
      update: vi.fn().mockImplementation(async ({ data }) => Object.assign(line, data)),
    },
    itemCostVariation: { count: vi.fn().mockResolvedValue(options.costs || 0), updateMany: vi.fn() },
    itemCostVariationHistory: {
      count: vi.fn().mockResolvedValue(0), findMany: vi.fn().mockResolvedValue([entry]),
      update: vi.fn().mockImplementation(async ({ data }) => Object.assign(entry, data)),
    },
    itemCostVariationHistoryAudit: { create: vi.fn() },
  };
  return { tx, item, movement, line, entry };
}
const params = { itemId: "item", conversionId: "source" };

describe("exclusão de conversão de compra", () => {
  it("permite excluir uma conversão sem uso e remove o vínculo restrito", async () => {
    const { tx } = fixture();
    expect(await deletePurchaseConversion(tx, params)).toEqual({ recalculated: 0 });
    expect(tx.itemPurchaseConversion.delete).toHaveBeenCalledWith({ where: { id: "source" } });
    expect(tx.itemUnit.deleteMany).toHaveBeenCalledWith({ where: { itemId: "item", unitCode: "UN" } });
  });

  it("a prévia consulta o uso real e não modifica os dados", async () => {
    const { tx } = fixture({ used: true });
    const { usage } = await inspectPurchaseConversionRemoval(tx, "item", "source");
    expect(usage).toMatchObject({ movementCount: 1, requiresReplacement: true, canReplace: true });
    expect(tx.stockMovement.findMany.mock.calls[0][0].where).toEqual({ itemId: "item", deletedAt: null,
      OR: [{ movementUnit: "UN" }, { quantityUnit: "UN" }, { newCostUnitAtImport: "UN" }] });
    expect(tx.itemPurchaseConversion.delete).not.toHaveBeenCalled();
    expect(tx.stockMovement.update).not.toHaveBeenCalled();
  });

  it("bloqueia exclusão direta quando há movimento usando a unidade", async () => {
    const { tx } = fixture({ used: true });
    await expect(deletePurchaseConversion(tx, params)).rejects.toThrow("substituta");
    expect(tx.itemPurchaseConversion.delete).not.toHaveBeenCalled();
  });

  it("substitui a unidade e recalcula apenas seus movimentos, preservando quantidade, total e documento", async () => {
    const { tx, movement, line, entry } = fixture({ used: true });
    expect(await deletePurchaseConversion(tx, { ...params, replacementUm: "UN130" })).toEqual({ recalculated: 1 });
    expect(movement).toMatchObject({ movementUnit: "UN130", quantityUnit: "UN130", quantityAmount: 5,
      newCostAtImport: 100, conversionFactorUsed: 0.1,
      metadata: { rawCostAmount: 10, rawCostTotalAmount: 50,
        unitReplacements: [expect.objectContaining({ fromUnit: "UN", toUnit: "UN130", originalQuantity: 5 })] } });
    expect(line).toMatchObject({ movementUnit: "UN130", unitEntry: "UN130", qtyEntry: 5,
      costAmount: 10, costTotalAmount: 50, convertedCostAmount: 100, rawData: { unit: "UN" } });
    expect(entry.costAmount).toBe(100);
    expect(tx.itemCostVariationHistoryAudit.create).toHaveBeenCalledWith({ data: expect.objectContaining({
      changeReason: "Substituição da unidade UN por UN130", costAmountAfter: 100,
    }) });
    expect(tx.stockMovement.findMany.mock.calls[1][0].where).toMatchObject({
      movementUnit: "UN130", id: { in: ["movement"] },
    });
    expect(tx.itemPurchaseConversion.delete).toHaveBeenCalled();
  });

  it("registra a substituição mesmo se o fator da unidade nova for igual", async () => {
    const { tx } = fixture({ used: true, targetFactor: 0.13 });
    expect(await deletePurchaseConversion(tx, { ...params, replacementUm: "UN130" })).toEqual({ recalculated: 1 });
    expect(tx.itemCostVariationHistoryAudit.create).toHaveBeenCalled();
  });

  it.each([
    { manual: true, used: true }, { pending: 1 }, { costs: 1 }, { consumptionUm: "UN" },
  ])("bloqueia substituição ambígua ou com dependências: %o", async (options) => {
    const { tx } = fixture(options);
    await expect(deletePurchaseConversion(tx, { ...params, replacementUm: "UN130" })).rejects.toThrow("bloqueada");
    expect(tx.stockMovement.update).not.toHaveBeenCalled();
    expect(tx.itemPurchaseConversion.delete).not.toHaveBeenCalled();
  });

  it("substitui também a configuração legada da unidade de compra padrão", async () => {
    const { tx } = fixture({ defaultUnit: "UN" });
    await expect(deletePurchaseConversion(tx, params)).rejects.toThrow("substituta");
    await deletePurchaseConversion(tx, { ...params, replacementUm: "UN130" });
    expect(tx.item.update).toHaveBeenCalledWith({ where: { id: "item" },
      data: { purchaseUm: "UN130", purchaseToConsumptionFactor: 0.1 } });
  });

  it.each(["UN", "OTHER"])('recusa substituta inválida "%s"', async (replacementUm) => {
    const { tx } = fixture({ used: true });
    await expect(deletePurchaseConversion(tx, { ...params, replacementUm })).rejects.toThrow();
    expect(tx.itemPurchaseConversion.delete).not.toHaveBeenCalled();
  });

  it.each([{ targetActive: false }, { targetFactor: 0 }])("recusa unidade inativa ou fator inválido", async (options) => {
    const { tx } = fixture({ used: true, ...options });
    await expect(deletePurchaseConversion(tx, { ...params, replacementUm: "UN130" })).rejects.toThrow("válida");
    expect(tx.stockMovement.update).not.toHaveBeenCalled();
  });

  it("recusa conversão de outro item ou inexistente", async () => {
    const { tx } = fixture();
    await expect(deletePurchaseConversion(tx, { ...params, conversionId: "unknown" })).rejects.toThrow("não encontrada");
    expect(tx.itemPurchaseConversion.delete).not.toHaveBeenCalled();
  });

  it("propaga falha do recálculo sem eliminar a conversão", async () => {
    const { tx } = fixture({ used: true });
    tx.itemCostVariationHistoryAudit.create.mockRejectedValue(new Error("audit failure"));
    await expect(deletePurchaseConversion(tx, { ...params, replacementUm: "UN130" })).rejects.toThrow("audit failure");
    expect(tx.itemPurchaseConversion.delete).not.toHaveBeenCalled();
  });
});
