import { loadWeeklySellingPriceReview } from "./weekly-selling-price-review.server";
import prismaClient from "~/lib/prisma/client.server";
import {
  isItemCostExcludedFromMetrics,
  normalizeItemCostToConsumptionUnit,
} from "~/domain/item/item-cost-metrics.server";
import { buildCostImpactGraphForItem } from "~/domain/costs/cost-impact-graph.server";

const DAY = 86_400_000;
export const WEEKLY_COST_CHANGE_THRESHOLD = 5;

// Completed calendar weeks, Monday 00:00 in America/Sao_Paulo (UTC-03).
export function weeklyCostPeriod(now = new Date()) {
  const local = new Date(now.getTime() - 3 * 3_600_000);
  const weekday = (local.getUTCDay() + 6) % 7;
  const end = new Date(
    Date.UTC(
      local.getUTCFullYear(),
      local.getUTCMonth(),
      local.getUTCDate() - weekday,
      3
    )
  );
  return {
    end,
    start: new Date(+end - 7 * DAY),
    baselineStart: new Date(+end - 35 * DAY),
  };
}

type Purchase = {
  itemId: string;
  itemVariationId: string;
  newCostAtImport: number;
  newCostUnitAtImport: string | null;
  movementAt: Date | null;
  appliedAt: Date;
  metadata?: unknown;
  Item: {
    id: string;
    name: string;
    consumptionUm: string | null;
    purchaseUm: string | null;
    purchaseToConsumptionFactor: number | null;
    ItemPurchaseConversion: { purchaseUm: string; factor: number }[];
  };
};

export function summarizeWeeklyPurchases(
  purchases: Purchase[],
  now = new Date()
) {
  const period = weeklyCostPeriod(now);
  const groups = new Map<
    string,
    {
      itemId: string;
      variationId: string;
      name: string;
      unit: string;
      recent: number[];
      baseline: number[];
      excluded: number;
    }
  >();
  let excludedSamples = 0;
  for (const purchase of purchases) {
    const date = purchase.movementAt ?? purchase.appliedAt;
    if (+date < +period.baselineStart || +date >= +period.end) continue;
    const key = `${purchase.itemId}:${purchase.itemVariationId}`;
    const group = groups.get(key) ?? {
      itemId: purchase.itemId,
      variationId: purchase.itemVariationId,
      name: purchase.Item.name,
      unit: purchase.Item.consumptionUm || "",
      recent: [],
      baseline: [],
      excluded: 0,
    };
    groups.set(key, group);
    const amount = normalizeItemCostToConsumptionUnit(
      {
        costAmount: purchase.newCostAtImport,
        unit: purchase.newCostUnitAtImport,
      },
      purchase.Item
    );
    if (
      !group.unit ||
      amount == null ||
      amount <= 0 ||
      isItemCostExcludedFromMetrics(purchase)
    ) {
      excludedSamples++;
      group.excluded++;
      continue;
    }
    (+date >= +period.start ? group.recent : group.baseline).push(amount);
  }
  const average = (values: number[]) =>
    values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
  const items = Array.from(groups.values())
    .map((group) => {
      const recentAverage = average(group.recent);
      const baselineAverage = average(group.baseline);
      const changePercent =
        recentAverage != null && baselineAverage != null
          ? (recentAverage / baselineAverage - 1) * 100
          : null;
      const status =
        recentAverage == null
          ? "no-purchases"
          : baselineAverage == null
          ? "no-baseline"
          : changePercent! >= WEEKLY_COST_CHANGE_THRESHOLD - 1e-9
          ? "rise"
          : changePercent! <= -WEEKLY_COST_CHANGE_THRESHOLD + 1e-9
          ? "drop"
          : "stable";
      return {
        itemId: group.itemId,
        variationId: group.variationId,
        name: group.name,
        unit: group.unit,
        recentAverage,
        baselineAverage,
        changePercent,
        status,
        recentSamples: group.recent.length,
        baselineSamples: group.baseline.length,
        excludedSamples: group.excluded,
      };
    })
    .sort(
      (a, b) => Math.abs(b.changePercent ?? 0) - Math.abs(a.changePercent ?? 0)
    );
  return {
    period,
    thresholdPercent: WEEKLY_COST_CHANGE_THRESHOLD,
    excludedSamples,
    items,
  };
}

export async function loadWeeklyCostReview(now = new Date()) {
  const db = prismaClient;
  const period = weeklyCostPeriod(now);
  const dateRange = { gte: period.baselineStart, lt: period.end };
  const purchases = await db.stockMovement.findMany({
    where: {
      deletedAt: null,
      direction: "entry",
      movementType: "import",
      Item: { active: true, classification: "insumo" },
      ItemVariation: { deletedAt: null },
      OR: [
        { movementAt: dateRange },
        { movementAt: null, appliedAt: dateRange },
      ],
    },
    select: {
      itemId: true,
      itemVariationId: true,
      newCostAtImport: true,
      newCostUnitAtImport: true,
      movementAt: true,
      appliedAt: true,
      metadata: true,
      Item: {
        select: {
          id: true,
          name: true,
          consumptionUm: true,
          purchaseUm: true,
          purchaseToConsumptionFactor: true,
          ItemPurchaseConversion: {
            select: { purchaseUm: true, factor: true },
          },
        },
      },
    },
  });
  const summary = summarizeWeeklyPurchases(purchases, now);
  const graphs = new Map<
    string,
    Awaited<ReturnType<typeof buildCostImpactGraphForItem>>
  >();
  for (const item of summary.items) {
    if (
      (item.status === "rise" || item.status === "drop") &&
      !graphs.has(item.itemId)
    ) {
      graphs.set(
        item.itemId,
        await buildCostImpactGraphForItem(db, item.itemId)
      );
    }
  }
  const sheetIds = [
    ...new Set(
      [...graphs.values()].flatMap((graph) => graph.affectedItemCostSheetIds)
    ),
  ];
  const sheets = sheetIds.length
    ? await db.itemCostSheet.findMany({
        where: { id: { in: sheetIds } },
        select: { id: true, name: true, itemId: true },
      })
    : [];
  const priceReviews = await loadWeeklySellingPriceReview([
    ...new Set(sheets.map((sheet) => sheet.itemId)),
  ]);
  return {
    ...summary,
    priceReviews,
    generatedAt: now.toISOString(),
    items: summary.items.map((item) => ({
      ...item,
      affectedSheets: sheets.filter((sheet) =>
        graphs.get(item.itemId)?.affectedItemCostSheetIds.includes(sheet.id)
      ),
      affectedMenuItemIds: graphs.get(item.itemId)?.affectedMenuItemIds ?? [],
    })),
    summary: {
      rises: summary.items.filter((item) => item.status === "rise").length,
      drops: summary.items.filter((item) => item.status === "drop").length,
      affectedSheets: sheets.length,
      affectedProducts: new Set(
        [...graphs.values()].flatMap((graph) => graph.affectedMenuItemIds)
      ).size,
    },
  };
}
