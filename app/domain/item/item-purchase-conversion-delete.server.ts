import { recalculatePurchaseConversionMovements } from "./item-purchase-conversion-recalculate.server";

export class PurchaseConversionRemovalError extends Error {}

export function purchaseUnitMovementWhere(itemId: string, unit: string) {
  return {
    itemId, deletedAt: null,
    OR: [{ movementUnit: unit }, { quantityUnit: unit }, { newCostUnitAtImport: unit }],
  };
}

export async function inspectPurchaseUnitUsage(tx: any, itemId: string, unit: string) {
  const [item, movements, pendingLineCount, currentCostCount, historyCostCount] = await Promise.all([
    tx.item.findUnique({ where: { id: itemId }, select: { consumptionUm: true, purchaseUm: true } }),
    tx.stockMovement.findMany({
      where: purchaseUnitMovementWhere(itemId, unit), include: { ImportLine: true },
    }),
    tx.stockMovementImportBatchLine.count({
      where: {
        mappedItemId: itemId, appliedAt: null, rolledBackAt: null,
        status: { notIn: ["ignored", "skipped_duplicate", "imported"] },
        OR: [{ movementUnit: unit }, { unitEntry: unit }, { unitConsumption: unit }, { targetUnit: unit }],
        StockMovements: { none: { deletedAt: null } },
      },
    }),
    tx.itemCostVariation.count({ where: { ItemVariation: { itemId }, unit, deletedAt: null } }),
    tx.itemCostVariationHistory.count({ where: { ItemVariation: { itemId }, unit } }),
  ]);
  if (!item) throw new PurchaseConversionRemovalError("Item não encontrado");
  const blockedMovementCount = movements.filter((movement: any) =>
    movement.movementUnit !== unit ||
    movement.newCostUnitAtImport !== item.consumptionUm ||
    movement.conversionSource !== "item_purchase_factor" ||
    Number(movement.ImportLine?.manualConversionFactor) > 0 ||
    (movement.ImportLine && movement.ImportLine.mappedItemId !== itemId)
  ).length;
  const usesConsumptionUnit = item.consumptionUm === unit;
  const usesDefaultPurchaseUnit = item.purchaseUm === unit;
  const otherCostCount = currentCostCount + historyCostCount;
  const requiresReplacement = movements.length > 0 || pendingLineCount > 0 || otherCostCount > 0 ||
    usesDefaultPurchaseUnit || usesConsumptionUnit;
  return {
    item, movements,
    usage: {
      purchaseUm: unit, movementCount: movements.length, pendingLineCount,
      blockedMovementCount, otherCostCount, usesConsumptionUnit, usesDefaultPurchaseUnit,
      requiresReplacement,
      canReplace: !usesConsumptionUnit && blockedMovementCount === 0 && pendingLineCount === 0 && otherCostCount === 0,
    },
  };
}

export async function inspectPurchaseConversionRemoval(tx: any, itemId: string, conversionId: string) {
  const conversion = await tx.itemPurchaseConversion.findUnique({ where: { id: conversionId } });
  if (!conversion || conversion.itemId !== itemId) {
    throw new PurchaseConversionRemovalError("Conversão não encontrada");
  }
  return { conversion, ...await inspectPurchaseUnitUsage(tx, itemId, conversion.purchaseUm) };
}

/** Must run inside a transaction; the preview is never trusted for deletion. */
export async function deletePurchaseConversion(tx: any, params: {
  itemId: string; conversionId: string; replacementUm?: string | null;
}) {
  const { conversion, item, movements, usage } = await inspectPurchaseConversionRemoval(
    tx, params.itemId, params.conversionId
  );
  if (usage.requiresReplacement && !params.replacementUm) {
    throw new PurchaseConversionRemovalError("Unidade em uso. Escolha uma unidade substituta antes de eliminar.");
  }
  let recalculated = 0;
  if (usage.requiresReplacement) {
    if (!usage.canReplace) {
      throw new PurchaseConversionRemovalError(
        "Exclusão bloqueada: revise as conversões manuais, importações pendentes, custos ou a unidade de consumo na aba Principal."
      );
    }
    if (params.replacementUm === conversion.purchaseUm) {
      throw new PurchaseConversionRemovalError("Escolha uma unidade diferente da que será eliminada");
    }
    const replacement = await tx.itemPurchaseConversion.findUnique({
      where: { itemId_purchaseUm: { itemId: params.itemId, purchaseUm: params.replacementUm } },
    });
    const unit = await tx.measurementUnit.findUnique({ where: { code: params.replacementUm } });
    if (!replacement || !unit?.active || !Number.isFinite(replacement.factor) || replacement.factor <= 0 ||
      replacement.purchaseUm === item.consumptionUm) {
      throw new PurchaseConversionRemovalError("Selecione uma conversão válida e ativa deste item");
    }
    for (const movement of movements) {
      const before = record(movement.metadata);
      const change = {
        at: new Date().toISOString(), fromUnit: conversion.purchaseUm, toUnit: replacement.purchaseUm,
        originalQuantity: movement.quantityAmount, originalQuantityUnit: movement.quantityUnit,
        previousFactor: movement.conversionFactorUsed, previousCost: movement.newCostAtImport,
      };
      await tx.stockMovement.update({
        where: { id: movement.id },
        data: {
          movementUnit: replacement.purchaseUm,
          quantityUnit: movement.quantityUnit === conversion.purchaseUm ? replacement.purchaseUm : movement.quantityUnit,
          metadata: {
            ...before, movementUnit: replacement.purchaseUm,
            quantityUnit: movement.quantityUnit === conversion.purchaseUm ? replacement.purchaseUm : movement.quantityUnit,
            unitReplacements: [...history(before), change],
          },
        },
      });
      if (movement.ImportLine) {
        const line = movement.ImportLine;
        const lineMetadata = record(line.metadata);
        await tx.stockMovementImportBatchLine.update({
          where: { id: line.id },
          data: {
            movementUnit: replacement.purchaseUm,
            unitEntry: line.unitEntry === conversion.purchaseUm ? replacement.purchaseUm : line.unitEntry,
            unitConsumption: line.unitConsumption === conversion.purchaseUm ? replacement.purchaseUm : line.unitConsumption,
            metadata: { ...lineMetadata, unitReplacements: [...history(lineMetadata), change] },
          },
        });
      }
    }
    if (movements.length > 0) {
      recalculated = await recalculatePurchaseConversionMovements(tx, {
        itemId: params.itemId, purchaseUm: replacement.purchaseUm,
        consumptionUm: item.consumptionUm, factor: replacement.factor,
        movementIds: movements.map((movement: any) => movement.id),
        previousPurchaseUm: conversion.purchaseUm,
      });
    }
    if (usage.usesDefaultPurchaseUnit) {
      await tx.item.update({
        where: { id: params.itemId },
        data: { purchaseUm: replacement.purchaseUm, purchaseToConsumptionFactor: replacement.factor },
      });
    }
  }
  await tx.itemPurchaseConversion.delete({ where: { id: conversion.id } });
  await tx.itemUnit.deleteMany({ where: { itemId: params.itemId, unitCode: conversion.purchaseUm } });
  return { recalculated };
}

function record(value: unknown): Record<string, any> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, any> : {};
}
function history(value: Record<string, any>) {
  return Array.isArray(value.unitReplacements) ? value.unitReplacements : [];
}
