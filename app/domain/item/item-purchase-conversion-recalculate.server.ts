/** Runs in the same transaction as the conversion update. Original purchase
 * quantities, prices, totals, dates and manual conversions remain unchanged. */
export async function recalculatePurchaseConversionMovements(
  tx: any,
  params: {
    itemId: string; purchaseUm: string; consumptionUm: string; factor: number;
    movementIds?: string[]; previousPurchaseUm?: string;
  }
) {
  if (!Number.isFinite(params.factor) || params.factor <= 0) {
    throw new Error("Informe um fator maior que zero");
  }
  const movements = await tx.stockMovement.findMany({
    where: {
      itemId: params.itemId,
      ...(params.movementIds ? { id: { in: params.movementIds } } : {}),
      deletedAt: null,
      movementUnit: params.purchaseUm,
      newCostUnitAtImport: params.consumptionUm,
      conversionSource: "item_purchase_factor",
    },
    include: { ImportLine: true },
  });
  let updated = 0;
  for (const movement of movements) {
    const oldFactor = Number(movement.conversionFactorUsed);
    if (oldFactor === params.factor && !params.previousPurchaseUm) continue;
    const line = movement.ImportLine;
    // Explicit per-movement overrides take precedence over the item setting.
    if (Number(line?.manualConversionFactor) > 0) continue;
    const metadata = jsonObject(movement.metadata);
    const rawCost = line?.costAmount ?? metadata.rawCostAmount ?? metadata.movementUnitCostAmount;
    const originalCost = rawCost == null
      ? Number(movement.newCostAtImport) * oldFactor
      : Number(rawCost);
    if ((!rawCost && !(oldFactor > 0)) || !Number.isFinite(originalCost) || originalCost <= 0) {
      throw new Error(`Não foi possível recuperar o custo original do movimento ${movement.id}`);
    }
    const costAmount = originalCost / params.factor;
    if (!Number.isFinite(costAmount) || costAmount <= 0) {
      throw new Error(`Custo recalculado inválido no movimento ${movement.id}`);
    }
    const correction = {
      action: "purchase_conversion_recalculated",
      at: new Date().toISOString(),
      purchaseUm: params.purchaseUm,
      ...(params.previousPurchaseUm ? { previousPurchaseUm: params.previousPurchaseUm } : {}),
      previousFactor: movement.conversionFactorUsed,
      factor: params.factor,
      previousCost: movement.newCostAtImport,
      costAmount,
    };
    await tx.stockMovement.update({
      where: { id: movement.id },
      data: {
        conversionFactorUsed: params.factor,
        newCostAtImport: costAmount,
        metadata: {
          ...metadata,
          conversionFactorUsed: params.factor,
          conversionCorrections: [...corrections(metadata), correction],
        },
      },
    });
    if (line && line.mappedItemId === params.itemId) {
      const lineMetadata = jsonObject(line.metadata);
      await tx.stockMovementImportBatchLine.update({
        where: { id: line.id },
        data: {
          conversionFactorUsed: params.factor,
          convertedCostAmount: costAmount,
          metadata: {
            ...lineMetadata,
            conversionCorrections: [...corrections(lineMetadata), correction],
          },
        },
      });
    }
    const historyEntries = await tx.itemCostVariationHistory.findMany({
      where: {
        referenceType: "stock-movement",
        referenceId: movement.id,
        ItemVariation: { itemId: params.itemId },
      },
    });
    for (const entry of historyEntries) {
      await tx.itemCostVariationHistoryAudit.create({
        data: {
          historyRecordId: entry.id,
          itemVariationId: entry.itemVariationId,
          costAmountBefore: entry.costAmount,
          costAmountAfter: costAmount,
          unitBefore: entry.unit,
          unitAfter: params.consumptionUm,
          sourceBefore: entry.source,
          sourceAfter: entry.source,
          validFromBefore: entry.validFrom,
          validFromAfter: entry.validFrom,
          changeReason: params.previousPurchaseUm
            ? `Substituição da unidade ${params.previousPurchaseUm} por ${params.purchaseUm}`
            : "Correção do fator de conversão de compra",
          metadata: correction,
        },
      });
      await tx.itemCostVariationHistory.update({
        where: { id: entry.id },
        data: { costAmount, unit: params.consumptionUm },
      });
    }
    // Only change the current cost if this movement is still its source.
    await tx.itemCostVariation.updateMany({
      where: {
        referenceType: "stock-movement",
        referenceId: movement.id,
        ItemVariation: { itemId: params.itemId },
        deletedAt: null,
      },
      data: { costAmount, unit: params.consumptionUm },
    });
    updated++;
  }
  return updated;
}

function jsonObject(value: unknown): Record<string, any> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, any>
    : {};
}

function corrections(metadata: Record<string, any>) {
  return Array.isArray(metadata.conversionCorrections) ? metadata.conversionCorrections : [];
}
