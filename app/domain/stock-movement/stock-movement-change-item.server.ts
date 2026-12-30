import { runCostImpactPipelineForItemChange } from "~/domain/costs/cost-impact-pipeline.server";
import { itemVariationPrismaEntity } from "~/domain/item/item-variation.prisma.entity.server";
import prismaClient from "~/lib/prisma/client.server";
import {
  ALIAS_SOURCE_TYPE,
  SOURCE_SYSTEM,
  resolveConversionForLine,
  resolveTargetUnit,
} from "./stock-movement-import.server";

const REFERENCE = "stock-movement";

// Flags written by movement deletion; a moved movement is valid again.
const HIDDEN_FLAGS = [
  "excludeFromMetrics",
  "hideFromItemHistory",
  "hideFromGlobalCostHistory",
  "rolledBackAt",
  "rolledBackBy",
  "rolledBackBecause",
  "deletedStockMovementAt",
  "deletedStockMovementId",
  "deletedWithoutCostRollback",
  "deletedBy",
  "deletedReason",
  "deletedAt",
];

function jsonObject(value: unknown): Record<string, any> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? { ...(value as Record<string, any>) }
    : {};
}

function withoutHiddenFlags(value: unknown) {
  const metadata = jsonObject(value);
  for (const flag of HIDDEN_FLAGS) delete metadata[flag];
  return metadata;
}

/**
 * Moves a movement (active or deleted) to another item. The movement becomes
 * the source of truth: it is detached from its import line, which is never
 * written to.
 */
export async function changeStockMovementItem(params: {
  movementId: string;
  itemId: string;
  actor?: string | null;
  /** Point the import alias to the new item, for future imports. */
  rememberItem?: boolean;
}) {
  const db = prismaClient as any;
  const movement = await db.stockMovement.findUnique({
    where: { id: params.movementId },
    include: { ImportLine: true },
  });
  if (!movement) throw new Error("Movimentação não encontrada");
  if (movement.itemId === params.itemId) {
    throw new Error("Movimentação já pertence a este item");
  }

  const item = await db.item.findUnique({
    where: { id: params.itemId },
    select: {
      id: true,
      name: true,
      purchaseUm: true,
      consumptionUm: true,
      purchaseToConsumptionFactor: true,
      ItemPurchaseConversion: { select: { purchaseUm: true, factor: true } },
    },
  });
  if (!item) throw new Error("Item não encontrado");

  const metadata = jsonObject(movement.metadata);
  const targetUnit = resolveTargetUnit(item);
  let cost = Number(movement.newCostAtImport);
  let unit = movement.newCostUnitAtImport;
  let conversionSource = movement.conversionSource;
  let conversionFactorUsed = movement.conversionFactorUsed;

  // Same target unit: the purchased goods cost the same under either item.
  if (String(unit || "").toUpperCase() !== targetUnit) {
    const conversion: any = await resolveConversionForLine(
      {
        movementUnit: movement.movementUnit || movement.quantityUnit,
        costAmount:
          metadata.movementUnitCostAmount ??
          metadata.rawCostAmount ??
          movement.ImportLine?.costAmount,
      },
      item
    );
    if (conversion.status !== "ready") {
      throw new Error(
        `Não foi possível converter o custo para ${item.name}: ${conversion.errorMessage}`
      );
    }
    cost = conversion.convertedCostAmount;
    unit = conversion.targetUnit;
    conversionSource = conversion.conversionSource;
    conversionFactorUsed = conversion.conversionFactorUsed;
  }

  const variation = await itemVariationPrismaEntity.findPrimaryVariationForItem(
    item.id,
    { ensureBaseIfMissing: true }
  );
  if (!variation?.id) throw new Error("Item sem variação para receber o custo");

  const now = new Date();
  const actor = params.actor || null;
  const validFrom = movement.movementAt || movement.appliedAt || now;

  await db.$transaction(async (tx: any) => {
    const previousCurrent = await tx.itemCostVariation.findUnique({
      where: { itemVariationId: movement.itemVariationId },
    });
    const newCurrent = await tx.itemCostVariation.findUnique({
      where: { itemVariationId: variation.id },
    });

    await tx.stockMovement.update({
      where: { id: movement.id },
      data: {
        itemId: item.id,
        itemVariationId: variation.id,
        newCostAtImport: cost,
        newCostUnitAtImport: unit,
        conversionSource,
        conversionFactorUsed,
        previousCostVariationId: newCurrent?.id || null,
        lastCostAtImport: newCurrent?.costAmount ?? null,
        lastCostUnitAtImport: newCurrent?.unit ?? null,
        avgCostAtImport: null,
        deletedAt: null,
        metadata: {
          ...withoutHiddenFlags(metadata),
          detachedFromImport: true,
          targetUnit: unit,
          itemChangeHistory: [
            ...(Array.isArray(metadata.itemChangeHistory)
              ? metadata.itemChangeHistory
              : []),
            {
              at: now.toISOString(),
              by: actor,
              fromItemId: movement.itemId,
              toItemId: item.id,
              restored: Boolean(movement.deletedAt),
            },
          ],
        },
      },
    });

    const historyEntries = await tx.itemCostVariationHistory.findMany({
      where: {
        itemVariationId: movement.itemVariationId,
        referenceType: REFERENCE,
        referenceId: movement.id,
      },
    });
    for (const entry of historyEntries) {
      await tx.itemCostVariationHistory.update({
        where: { id: entry.id },
        data: {
          itemVariationId: variation.id,
          costAmount: cost,
          unit,
          metadata: withoutHiddenFlags(entry.metadata),
        },
      });
    }
    if (historyEntries.length === 0) {
      await tx.itemCostVariationHistory.create({
        data: {
          itemVariationId: variation.id,
          costAmount: cost,
          previousCostAmount: Number(newCurrent?.costAmount || 0),
          unit,
          source: movement.movementType,
          referenceType: REFERENCE,
          referenceId: movement.id,
          validFrom,
          createdBy: actor,
          metadata: { stockMovementId: movement.id },
        },
      });
    }

    // Old item: if its current cost came from this movement, fall back to the
    // latest remaining movement, or to the cost in force before this one.
    if (previousCurrent?.referenceId === movement.id) {
      const latest = await tx.stockMovement.findFirst({
        where: { itemVariationId: movement.itemVariationId, deletedAt: null },
        orderBy: [{ movementAt: "desc" }, { appliedAt: "desc" }],
      });
      const where = { itemVariationId: movement.itemVariationId };
      if (latest) {
        await tx.itemCostVariation.update({
          where,
          data: {
            costAmount: latest.newCostAtImport,
            unit: latest.newCostUnitAtImport,
            source: latest.movementType,
            referenceType: REFERENCE,
            referenceId: latest.id,
            validFrom: latest.movementAt || latest.appliedAt,
            updatedBy: actor,
          },
        });
      } else if (Number(movement.lastCostAtImport) > 0) {
        await tx.itemCostVariation.update({
          where,
          data: {
            costAmount: movement.lastCostAtImport,
            unit: movement.lastCostUnitAtImport,
            source: "manual",
            referenceType: "stock-movement-delete",
            referenceId: movement.id,
            validFrom: now,
            updatedBy: actor,
          },
        });
      } else {
        await tx.itemCostVariation.delete({ where });
      }
    }

    // New item: only a movement at least as recent as the current cost wins.
    if (!newCurrent || newCurrent.deletedAt || newCurrent.validFrom <= validFrom) {
      const data = {
        costAmount: cost,
        previousCostAmount: Number(newCurrent?.costAmount || 0),
        unit,
        source: movement.movementType,
        referenceType: REFERENCE,
        referenceId: movement.id,
        validFrom,
        updatedBy: actor,
        deletedAt: null,
      };
      await tx.itemCostVariation.upsert({
        where: { itemVariationId: variation.id },
        update: data,
        create: { ...data, itemVariationId: variation.id },
      });
    }

    const alias = movement.ImportLine?.ingredientNameNormalized;
    if (params.rememberItem && alias) {
      const data = {
        aliasName: movement.ImportLine.ingredientName,
        itemId: item.id,
        active: true,
      };
      await tx.itemImportAlias.upsert({
        where: {
          sourceSystem_sourceType_aliasNormalized: {
            sourceSystem: SOURCE_SYSTEM,
            sourceType: ALIAS_SOURCE_TYPE,
            aliasNormalized: alias,
          },
        },
        create: {
          ...data,
          sourceSystem: SOURCE_SYSTEM,
          sourceType: ALIAS_SOURCE_TYPE,
          aliasNormalized: alias,
          createdBy: actor,
        },
        update: data,
      });
    }
  });

  // The swap is already committed: a recalculation failure is only a warning.
  let warning: string | null = null;
  try {
    for (const itemId of [movement.itemId, item.id]) {
      await runCostImpactPipelineForItemChange({
        db,
        itemId,
        sourceType: "stock-movement-item-change",
        sourceRefId: movement.id,
        updatedBy: actor,
      });
    }
  } catch (error) {
    console.error("changeStockMovementItem: recalculation failed", error);
    warning = "Item trocado, mas o recálculo das fichas de custo falhou.";
  }

  return {
    movementId: movement.id,
    itemId: item.id,
    itemName: item.name,
    warning,
  };
}
