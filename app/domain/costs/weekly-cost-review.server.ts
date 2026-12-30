import { loadWeeklyCostCommercialSheets } from "./weekly-cost-commercial-scope.server";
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
  const monthReference = new Date(end);
  monthReference.setUTCDate(1);
  monthReference.setUTCMonth(monthReference.getUTCMonth() - 1);
  const lastDay = new Date(
    Date.UTC(
      monthReference.getUTCFullYear(),
      monthReference.getUTCMonth() + 1,
      0
    )
  ).getUTCDate();
  monthReference.setUTCDate(Math.min(end.getUTCDate(), lastDay));
  return {
    monthReference,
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
      purchases: { amount: number; at: Date; appliedAt: Date }[];
      excluded: number;
    }
  >();
  let excludedSamples = 0;
  for (const purchase of purchases) {
    const date = purchase.movementAt ?? purchase.appliedAt;
    if (+date >= +period.end) continue;
    const key = `${purchase.itemId}:${purchase.itemVariationId}`;
    const group = groups.get(key) ?? {
      itemId: purchase.itemId,
      variationId: purchase.itemVariationId,
      name: purchase.Item.name,
      unit: purchase.Item.consumptionUm || "",
      purchases: [],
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
    group.purchases.push({ amount, at: date, appliedAt: purchase.appliedAt });
  }
  const classify = (change: number | null) =>
    change == null
      ? "no-baseline"
      : change >= WEEKLY_COST_CHANGE_THRESHOLD - 1e-9
      ? "rise"
      : change <= -WEEKLY_COST_CHANGE_THRESHOLD + 1e-9
      ? "drop"
      : "stable";
  const items = Array.from(groups.values())
    .map((group) => {
      // Snapshots carry the last valid purchase forward, even across several weeks without purchases.
      const ordered = group.purchases.sort(
        (a, b) =>
          +b.at - +a.at || +b.appliedAt - +a.appliedAt || b.amount - a.amount
      );
      const current = ordered[0];
      const previousWeek = ordered.find(
        (purchase) => +purchase.at < +period.start
      );
      const previousMonth = ordered.find(
        (purchase) => +purchase.at < +period.monthReference
      );
      const recentAverage = current?.amount ?? null;
      const baselineAverage = previousWeek?.amount ?? null;
      const monthlyReferenceCost = previousMonth?.amount ?? null;
      const changePercent =
        recentAverage != null && baselineAverage != null
          ? (recentAverage / baselineAverage - 1) * 100
          : null;
      const monthlyChangePercent =
        recentAverage != null && monthlyReferenceCost != null
          ? (recentAverage / monthlyReferenceCost - 1) * 100
          : null;
      const weeklyStatus = classify(changePercent);
      const monthlyStatus = classify(monthlyChangePercent);
      const reviewChangePercent =
        [changePercent, monthlyChangePercent]
          .filter((value): value is number => value != null)
          .sort((a, b) => Math.abs(b) - Math.abs(a))[0] ?? null;
      const status =
        current == null ? "no-purchases" : classify(reviewChangePercent);
      return {
        itemId: group.itemId,
        variationId: group.variationId,
        name: group.name,
        unit: group.unit,
        recentAverage,
        baselineAverage,
        changePercent,
        status,
        monthlyReferenceCost,
        monthlyChangePercent,
        weeklyStatus,
        monthlyStatus,
        reviewChangePercent,
        lastPurchaseAt: current?.at.toISOString() ?? null,
        previousWeekPurchaseAt: previousWeek?.at.toISOString() ?? null,
        previousMonthPurchaseAt: previousMonth?.at.toISOString() ?? null,
        carriedForward: current != null && +current.at < +period.start,
        recentSamples: ordered.filter(
          (purchase) => +purchase.at >= +period.start
        ).length,
        baselineSamples: ordered.filter(
          (purchase) =>
            +purchase.at < +period.start &&
            +purchase.at >= +period.baselineStart
        ).length,
        excludedSamples: group.excluded,
      };
    })
    .sort(
      (a, b) =>
        Math.abs(b.reviewChangePercent ?? 0) -
        Math.abs(a.reviewChangePercent ?? 0)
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
  // Include older purchases so infrequently bought ingredients retain a valid reference.
  const dateRange = { lt: period.end };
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
        await buildCostImpactGraphForItem(db, item.itemId, {
          activeSheetsOnly: true,
        })
      );
    }
  }
  const sheetIds = [
    ...new Set(
      [...graphs.values()].flatMap((graph) => graph.affectedItemCostSheetIds)
    ),
  ];
  const sheets = await loadWeeklyCostCommercialSheets(db, sheetIds);
  const items = summary.items.flatMap((item) => {
    if (item.status !== "rise" && item.status !== "drop") return [];
    const impacted = new Set(graphs.get(item.itemId)?.affectedItemCostSheetIds);
    const affectedSheets = sheets.filter((sheet) =>
      impacted.has(sheet.baseItemCostSheetId ?? sheet.id)
    );
    if (!affectedSheets.length) return [];
    return [
      {
        ...item,
        affectedSheets: affectedSheets.map(({ id, name, itemId }) => ({
          id,
          name,
          itemId,
        })),
        // Compatibility field: products are native Items, as in the public menu.
        affectedMenuItemIds: [
          ...new Set(affectedSheets.map((sheet) => sheet.itemId)),
        ],
      },
    ];
  });
  const priceReviews = await loadWeeklySellingPriceReview(
    [...new Set(sheets.map((sheet) => sheet.itemId))],
    sheets
  );
  return {
    ...summary,
    priceReviews,
    generatedAt: now.toISOString(),
    items: items.map((item) => {
      const affectedSheetIds = new Set(
        item.affectedSheets.map((sheet) => sheet.id)
      );
      const variations = new Set(
        sheets
          .filter((sheet) => affectedSheetIds.has(sheet.id))
          .map((sheet) => `${sheet.itemId}:${sheet.itemVariationId}`)
      );
      return {
        ...item,
        affectedPrices: priceReviews.filter((row) =>
          variations.has(`${row.itemId}:${row.itemVariationId}`)
        ),
      };
    }),
    summary: {
      rises: items.filter((item) => item.status === "rise").length,
      drops: items.filter((item) => item.status === "drop").length,
      affectedSheets: new Set(
        items.flatMap((item) => item.affectedSheets.map((sheet) => sheet.id))
      ).size,
      affectedProducts: new Set(
        items.flatMap((item) => item.affectedMenuItemIds)
      ).size,
    },
  };
}
