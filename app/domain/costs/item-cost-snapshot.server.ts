import {
  calculateItemCostMetrics,
  getItemAverageCostWindowDays,
} from "~/domain/item/item-cost-metrics.server";

export type ItemCostSnapshot = {
  itemVariationId: string | null;
  lastUnitCostAmount: number;
  avgUnitCostAmount: number;
  averageWindowDays: number;
  historyCount: number;
};

function hasAnyCostHistory(target: any) {
  return Boolean(
    target?.ItemCostVariation ||
      (Array.isArray(target?.ItemCostVariationHistory) &&
        target.ItemCostVariationHistory.length > 0)
  );
}

function buildItemVariationInclude() {
  return {
    Item: {
      select: {
        id: true,
        purchaseUm: true,
        consumptionUm: true,
        purchaseToConsumptionFactor: true,
      },
    },
    ItemCostVariation: {
      select: {
        costAmount: true,
        unit: true,
        validFrom: true,
        createdAt: true,
        source: true,
      },
    },
    ItemCostVariationHistory: {
      select: {
        costAmount: true,
        unit: true,
        validFrom: true,
        createdAt: true,
        source: true,
        metadata: true,
      },
      orderBy: [{ validFrom: "desc" }, { createdAt: "desc" }],
      take: 100,
    },
    Variation: {
      select: { kind: true, code: true },
    },
  };
}

async function findTargetItemVariation(params: {
  db: any;
  itemId?: string | null;
  variationId?: string | null;
  itemVariationId?: string | null;
}) {
  const { db } = params;

  if (params.itemVariationId) {
    return await db.itemVariation.findUnique({
      where: { id: params.itemVariationId },
      include: buildItemVariationInclude(),
    });
  }

  const itemId = String(params.itemId || "").trim();
  if (!itemId) return null;

  if (params.variationId) {
    const exact = await db.itemVariation.findFirst({
      where: { itemId, variationId: params.variationId, deletedAt: null },
      include: buildItemVariationInclude(),
    });
    if (hasAnyCostHistory(exact)) return exact;

    const fallback = await db.itemVariation.findFirst({
      where: { itemId, deletedAt: null },
      include: buildItemVariationInclude(),
      orderBy: [{ isReference: "desc" }, { createdAt: "asc" }],
    });
    if (hasAnyCostHistory(fallback)) return fallback;
    return exact || fallback;
  }

  return await db.itemVariation.findFirst({
    where: { itemId, deletedAt: null },
    include: buildItemVariationInclude(),
    orderBy: [{ isReference: "desc" }, { createdAt: "asc" }],
  });
}

export async function resolveItemCostSnapshot(params: {
  db: any;
  itemId?: string | null;
  variationId?: string | null;
  itemVariationId?: string | null;
  now?: Date;
}): Promise<ItemCostSnapshot> {
  const target = await findTargetItemVariation(params);
  const averageWindowDays = await getItemAverageCostWindowDays(params.db);

  return snapshotFromTarget(target, averageWindowDays, params.now);
}

function snapshotFromTarget(target: any, averageWindowDays: number, now?: Date): ItemCostSnapshot {
  if (!target?.id || !target.Item) {
    return {
      itemVariationId: null,
      lastUnitCostAmount: 0,
      avgUnitCostAmount: 0,
      averageWindowDays,
      historyCount: 0,
    };
  }

  const currentCost = target.ItemCostVariation;
  const historyRows = Array.isArray(target.ItemCostVariationHistory)
    ? target.ItemCostVariationHistory
    : [];
  const historyForMetrics =
    historyRows.length > 0 ? historyRows : currentCost ? [currentCost] : [];

  const metrics = calculateItemCostMetrics({
    item: target.Item,
    history: historyForMetrics,
    averageWindowDays,
    now,
  });

  const lastUnitCostAmount = Number(metrics.latestCostPerConsumptionUnit ?? 0);
  const avgUnitCostAmount = Number(
    metrics.averageCostPerConsumptionUnit ??
      metrics.latestCostPerConsumptionUnit ??
      0
  );

  return {
    itemVariationId: target.id,
    lastUnitCostAmount,
    avgUnitCostAmount,
    averageWindowDays,
    historyCount: metrics.averageSamplesCount,
  };
}


// Same source selection and metrics as resolveItemCostSnapshot, shared across a page.
export async function resolveItemCostSnapshots(params: {
  db: any;
  requests: Array<{ itemId: string; variationId?: string | null }>;
  now?: Date;
}) {
  const results = new Map<string, ItemCostSnapshot>();
  if (!params.requests.length) return results;
  const itemIds = [...new Set(params.requests.map(request => request.itemId))];
  const [variations, averageWindowDays] = await Promise.all([
    params.db.itemVariation.findMany({
      where: { itemId: { in: itemIds }, deletedAt: null },
      include: buildItemVariationInclude(),
      orderBy: [{ isReference: "desc" }, { createdAt: "asc" }],
    }),
    getItemAverageCostWindowDays(params.db),
  ]);
  const byItem = new Map<string, any[]>();
  for (const variation of variations) {
    if (!byItem.has(variation.itemId)) byItem.set(variation.itemId, []);
    byItem.get(variation.itemId)!.push(variation);
  }
  for (const request of params.requests) {
    const candidates = byItem.get(request.itemId) || [];
    const fallback = candidates[0];
    const exact = request.variationId
      ? candidates.find(variation => variation.variationId === request.variationId)
      : undefined;
    const target = request.variationId
      ? hasAnyCostHistory(exact) ? exact : hasAnyCostHistory(fallback) ? fallback : exact || fallback
      : fallback;
    results.set(`${request.itemId}:${request.variationId || ""}`, snapshotFromTarget(target, averageWindowDays, params.now));
  }
  return results;
}
