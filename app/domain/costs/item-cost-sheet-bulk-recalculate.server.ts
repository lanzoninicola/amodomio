import { createCostSheetReadCache } from "./cost-sheet-read-cache.server";
import prismaClient from "~/lib/prisma/client.server";
import { findAffectedCostSheetsForItems } from "./cost-sheet-impact-batch.server";
import { recalcItemCostSheetTotals } from "~/domain/costs/item-cost-sheet-recalc.server";

import {
  createCostSheetFreshnessChecker,
  preloadFreshnessItemSnapshots,
  type CostSheetFreshness,
} from "./item-cost-sheet-freshness.server";

const DEFAULT_COST_CHANGE_WINDOW_DAYS = 60;
const DEFAULT_PAGE_SIZE = 25;

export interface ItemCostSheetBulkScanFilters {
  rootSheetId?: string;
  itemId?: string;
  search?: string;
  onlyActive?: boolean;
  onlyWithComponents?: boolean;
  page?: number;
  pageSize?: number;
  channelId?: string;
}

export interface ItemCostSheetBulkScanReason {
  code: "costChange" | "eligible" | "noComponents";
  label: string;
  detail: string;
  count: number;
}

export interface ItemCostSheetBulkCostChange {
  itemId: string;
  itemName: string;
  costAmount: number;
  previousCostAmount: number;
}

export type ItemCostSheetBulkCostTrend =
  | "increase"
  | "decrease"
  | "mixed"
  | "unchanged";

export interface ItemCostSheetBulkScanRow {
  rootSheetId: string;
  itemId: string;
  itemName: string;
  sheetName: string;
  isActive: boolean;
  componentCount: number;
  variationCount: number;
  costAmount: number;
  updatedAt: Date;
  freshness: CostSheetFreshness;
  reasonSummary: string;
  reasons: ItemCostSheetBulkScanReason[];
  costChangeTrend: ItemCostSheetBulkCostTrend;
  costChangeCount: number;
}

export interface ItemCostSheetBulkScanResult {
  totalSheets: number;
  activeSheets: number;
  sheetsWithComponents: number;
  totalComponents: number;
  page: number;
  pageSize: number;
  totalPages: number;
  sheets: ItemCostSheetBulkScanRow[];
}

export interface ItemCostSheetBulkRecalculateRow {
  rootSheetId: string;
  itemId: string;
  itemName: string;
  sheetName: string;
  updatedSheets: number;
  publishedSnapshots: number;
  skipped: boolean;
  errors: number;
  log: string[];
}

export interface ItemCostSheetBulkRecalculateResult {
  results: ItemCostSheetBulkRecalculateRow[];
  totals: {
    updated: number;
    skipped: number;
    errors: number;
    publishedSnapshots: number;
  };
}

async function supportsComponentModel(db: any) {
  try {
    return Boolean(
      db?.itemCostSheetComponent &&
        typeof db.itemCostSheetComponent.findMany === "function"
    );
  } catch {
    return false;
  }
}

function hasMeaningfulCostChange(
  currentCostAmount: number,
  previousCostAmount: number
) {
  return (
    Number(currentCostAmount || 0).toFixed(4) !==
    Number(previousCostAmount || 0).toFixed(4)
  );
}

function getCostChangeTrend(
  changes: ItemCostSheetBulkCostChange[]
): ItemCostSheetBulkCostTrend {
  const hasIncrease = changes.some(
    (change) => change.costAmount > change.previousCostAmount
  );
  const hasDecrease = changes.some(
    (change) => change.costAmount < change.previousCostAmount
  );

  if (hasIncrease && hasDecrease) return "mixed";
  if (hasIncrease) return "increase";
  if (hasDecrease) return "decrease";
  return "unchanged";
}

async function getCostChangeWindowDays(db: any) {
  if (typeof db.setting?.findFirst !== "function")
    return DEFAULT_COST_CHANGE_WINDOW_DAYS;

  const setting = await db.setting.findFirst({
    where: {
      context: "items.cost",
      name: "averageWindowDays",
    },
    orderBy: [{ createdAt: "desc" }],
    select: { value: true },
  });
  const parsed = Number(setting?.value ?? DEFAULT_COST_CHANGE_WINDOW_DAYS);
  if (!Number.isFinite(parsed) || parsed <= 0)
    return DEFAULT_COST_CHANGE_WINDOW_DAYS;
  return Math.max(Math.round(parsed), DEFAULT_COST_CHANGE_WINDOW_DAYS);
}

async function findRecentCostChangesByAffectedSheetId(
  db: any,
  candidateRootIds: string[]
): Promise<Map<string, ItemCostSheetBulkCostChange[]>> {
  const rootIds = new Set(
    candidateRootIds.map((id) => String(id || "").trim()).filter(Boolean)
  );
  const changesBySheetId = new Map<string, ItemCostSheetBulkCostChange[]>();
  if (
    rootIds.size === 0 ||
    typeof db.itemCostVariationHistory?.findMany !== "function"
  ) {
    return changesBySheetId;
  }

  const windowDays = await getCostChangeWindowDays(db);
  const since = new Date();
  since.setDate(since.getDate() - windowDays);

  const recentHistory = await db.itemCostVariationHistory.findMany({
    where: {
      OR: [{ validFrom: { gte: since } }, { createdAt: { gte: since } }],
    },
    orderBy: [{ validFrom: "desc" }, { createdAt: "desc" }],
    select: {
      costAmount: true,
      previousCostAmount: true,
      ItemVariation: {
        select: {
          Item: { select: { id: true, name: true } },
        },
      },
    },
  });

  const latestByItemId = new Map<string, ItemCostSheetBulkCostChange>();
  for (const row of recentHistory) {
    const itemId = String(row.ItemVariation?.Item?.id || "").trim();
    if (!itemId || latestByItemId.has(itemId)) continue;

    const change = {
      itemId,
      itemName: String(row.ItemVariation?.Item?.name || itemId),
      costAmount: Number(row.costAmount || 0),
      previousCostAmount: Number(row.previousCostAmount || 0),
    };
    if (hasMeaningfulCostChange(change.costAmount, change.previousCostAmount)) {
      latestByItemId.set(itemId, change);
    }
  }

  const changes = Array.from(latestByItemId.values());
  const impacts = await findAffectedCostSheetsForItems(
    db, changes.map(change => change.itemId)
  );
  for (const change of changes) {
    for (const rootSheetId of impacts.get(change.itemId) || []) {
      if (!rootIds.has(rootSheetId)) continue;
      const existing = changesBySheetId.get(rootSheetId) || [];
      existing.push(change);
      changesBySheetId.set(rootSheetId, existing);
    }
  }

  return changesBySheetId;
}

export async function getItemCostSheetRecalculationCostChanges(
  rootSheetId: string
): Promise<ItemCostSheetBulkCostChange[]> {
  const normalizedRootSheetId = String(rootSheetId || "").trim();
  if (!normalizedRootSheetId) return [];

  const changesBySheetId = await findRecentCostChangesByAffectedSheetId(
    prismaClient as any,
    [normalizedRootSheetId]
  );

  return (changesBySheetId.get(normalizedRootSheetId) || []).sort((a, b) =>
    a.itemName.localeCompare(b.itemName, "pt-BR")
  );
}

function buildRecalculationReasons(params: {
  componentCount: number;
  isActive: boolean;
  costChanges: ItemCostSheetBulkCostChange[];
}): ItemCostSheetBulkScanReason[] {
  const reasons: ItemCostSheetBulkScanReason[] = [];
  const costChangeCount = params.costChanges.length;

  if (costChangeCount > 0) {
    reasons.push({
      code: "costChange",
      label: "Histórico de reajustes",
      detail: `${costChangeCount} insumo(s) com alteração recente; esse histórico não indica recálculo pendente.`,
      count: costChangeCount,
    });
  }

  if (params.componentCount > 0) {
    reasons.push({
      code: "eligible",
      label: "Elegível",
      detail: params.isActive
        ? "Aparece porque é uma ficha raiz ativa com composição recalculável."
        : "Aparece porque é uma ficha raiz com composição recalculável.",
      count: 1,
    });
  }

  if (reasons.length === 0) {
    reasons.push({
      code: "noComponents",
      label: "Sem composição",
      detail:
        "Sem componentes cadastrados; recálculo normalmente não altera custo",
      count: 0,
    });
  }

  return reasons;
}

export async function scanItemCostSheetsForBulkRecalculation(
  filters: ItemCostSheetBulkScanFilters = {}
): Promise<ItemCostSheetBulkScanResult> {
  const db = prismaClient as any;
  const rootSheetId = String(filters.rootSheetId || "").trim();
  const itemId = String(filters.itemId || "").trim();
  const search = String(filters.search || "").trim();
  const onlyActive = Boolean(filters.onlyActive);
  const onlyWithComponents = Boolean(filters.onlyWithComponents);
  const channelId = String(filters.channelId || "").trim();
  const requestedPage = Math.max(1, Math.floor(Number(filters.page) || 1));
  const pageSize = Math.min(
    100,
    Math.max(1, Math.floor(Number(filters.pageSize) || DEFAULT_PAGE_SIZE))
  );

  const rootWhere = {
    baseItemCostSheetId: null,
    ...(rootSheetId ? { id: rootSheetId } : {}),
    ...(!rootSheetId && itemId ? { itemId } : {}),
    ...(onlyActive ? { isActive: true } : {}),
    ...(onlyWithComponents ? { ItemCostSheetComponent: { some: {} } } : {}),
    ...(channelId
      ? {
          Item: {
            is: {
              ItemSellingChannelItem: {
                some: { itemSellingChannelId: channelId, visible: true },
              },
            },
          },
        }
      : {}),
    ...(!rootSheetId && !itemId && search
      ? {
          OR: [
            { name: { contains: search, mode: "insensitive" } },
            { Item: { name: { contains: search, mode: "insensitive" } } },
          ],
        }
      : {}),
  };

  const [totalSheets, activeSheets, countedSheetsWithComponents] =
    await Promise.all([
      db.itemCostSheet.count({ where: rootWhere }),
      db.itemCostSheet.count({
        where: { ...rootWhere, isActive: true },
      }),
      onlyWithComponents
        ? Promise.resolve(null)
        : db.itemCostSheet.count({
            where: {
              ...rootWhere,
              ItemCostSheetComponent: { some: {} },
            },
          }),
    ]);
  const sheetsWithComponents = onlyWithComponents
    ? totalSheets
    : Number(countedSheetsWithComponents || 0);

  const totalPages = Math.max(1, Math.ceil(totalSheets / pageSize));
  const page = Math.min(requestedPage, totalPages);

  const roots = await db.itemCostSheet.findMany({
    where: rootWhere,
    select: {
      id: true,
      itemId: true,
      name: true,
      isActive: true,
      costAmount: true,
      updatedAt: true,
      Item: {
        select: {
          name: true,
        },
      },
    },
    orderBy: [{ updatedAt: "desc" }],
    skip: (page - 1) * pageSize,
    take: pageSize,
  });

  const rootIds = roots
    .map((sheet: any) => String(sheet.id || ""))
    .filter(Boolean);
  if (rootIds.length === 0) {
    return {
      totalSheets,
      activeSheets,
      sheetsWithComponents,
      totalComponents: 0,
      page,
      pageSize,
      totalPages,
      sheets: [],
    };
  }

  const hasComponentModel = await supportsComponentModel(db);
  const [allSheets, componentRows, costChangesBySheetId] = await Promise.all([
    db.itemCostSheet.findMany({
      where: {
        OR: [{ id: { in: rootIds } }, { baseItemCostSheetId: { in: rootIds } }],
      },
      select: {
        id: true,
        baseItemCostSheetId: true,
        itemVariationId: true,
        costAmount: true,
      },
    }),
    hasComponentModel
      ? db.itemCostSheetComponent.findMany({
          where: { itemCostSheetId: { in: rootIds } },
          include: {
            ItemCostSheetVariationComponent: {
              include: { ItemVariation: { select: { variationId: true } } },
            },
          },
        })
      : db.itemCostSheetLine.findMany({
          where: { itemCostSheetId: { in: rootIds } },
          select: { itemCostSheetId: true },
        }),
    findRecentCostChangesByAffectedSheetId(db, rootIds),
  ]);

  const variationCountByRootId = new Map<string, number>();
  for (const row of allSheets) {
    if (!row.baseItemCostSheetId) continue;
    const rootSheetId = String(row.baseItemCostSheetId);
    variationCountByRootId.set(
      rootSheetId,
      Number(variationCountByRootId.get(rootSheetId) || 0) + 1
    );
  }

  const componentCountByRootId = new Map<string, number>();
  for (const row of componentRows) {
    const rootSheetId = String(row.itemCostSheetId || "");
    if (!rootSheetId) continue;
    componentCountByRootId.set(
      rootSheetId,
      Number(componentCountByRootId.get(rootSheetId) || 0) + 1
    );
  }

  const verificationDb = createCostSheetReadCache(db);
  let itemSnapshots: Map<string, any> | undefined;
  if (hasComponentModel) {
    try {
      itemSnapshots = await preloadFreshnessItemSnapshots(verificationDb, componentRows);
    } catch (error) {
      // A failed source must still be reported by the per-sheet verification.
      console.error("[cost-sheet-freshness] Batch preload failed", error);
    }
  }
  const checkFreshness = createCostSheetFreshnessChecker(verificationDb, hasComponentModel
    ? { rootIds, sheets: allSheets, components: componentRows, itemSnapshots }
    : undefined);
  const freshnessById = new Map<string, CostSheetFreshness>();
  // Limit concurrent source lookups to avoid exhausting the connection pool.
  for (let index = 0; index < rootIds.length; index += 3) {
    await Promise.all(
      rootIds.slice(index, index + 3).map(async (id: string) => {
        freshnessById.set(id, await checkFreshness(id));
      })
    );
  }
  const sheets = roots.map((sheet: any) => {
    const rootSheetId = String(sheet.id || "");
    const componentCount = Number(componentCountByRootId.get(rootSheetId) || 0);
    const isActive = Boolean(sheet.isActive);
    const costChanges = costChangesBySheetId.get(rootSheetId) || [];
    const reasons = buildRecalculationReasons({
      componentCount,
      isActive,
      costChanges,
    });
    return {
      rootSheetId,
      itemId: String(sheet.itemId || ""),
      itemName: String(sheet.Item?.name || "Item sem nome"),
      sheetName:
        String(sheet.name || "").trim() ||
        `Ficha tecnica ${String(sheet.Item?.name || "Item")}`,
      isActive,
      componentCount,
      variationCount: Number(variationCountByRootId.get(rootSheetId) || 1),
      costAmount: Number(sheet.costAmount || 0),
      updatedAt: new Date(sheet.updatedAt),
      freshness: freshnessById.get(rootSheetId)!,
      reasonSummary: reasons.map((reason) => reason.label).join(", "),
      reasons,
      costChangeTrend: getCostChangeTrend(costChanges),
      costChangeCount: costChanges.length,
    };
  });

  return {
    totalSheets,
    activeSheets,
    sheetsWithComponents,
    totalComponents: sheets.reduce(
      (acc, sheet) => acc + Number(sheet.componentCount || 0),
      0
    ),
    page,
    pageSize,
    totalPages,
    sheets,
  };
}

export async function recalculateItemCostSheetsInBulk(
  rootSheetIds: string[]
): Promise<ItemCostSheetBulkRecalculateResult> {
  const db = prismaClient as any;
  const uniqueRootIds = Array.from(
    new Set(
      rootSheetIds.map((value) => String(value || "").trim()).filter(Boolean)
    )
  );

  if (uniqueRootIds.length === 0) {
    return {
      results: [],
      totals: { updated: 0, skipped: 0, errors: 0, publishedSnapshots: 0 },
    };
  }

  const roots = await db.itemCostSheet.findMany({
    where: {
      id: { in: uniqueRootIds },
      baseItemCostSheetId: null,
    },
    select: {
      id: true,
      itemId: true,
      name: true,
      Item: {
        select: {
          name: true,
        },
      },
    },
  });

  const rootById = new Map<string, any>(
    roots.map((sheet: any) => [String(sheet.id || ""), sheet])
  );

  const results: ItemCostSheetBulkRecalculateRow[] = [];
  const totals = {
    updated: 0,
    skipped: 0,
    errors: 0,
    publishedSnapshots: 0,
  };

  for (const rootSheetId of uniqueRootIds) {
    const root = rootById.get(rootSheetId);
    const baseRow = {
      rootSheetId,
      itemId: String(root?.itemId || ""),
      itemName: String(root?.Item?.name || "Item sem nome"),
      sheetName:
        String(root?.name || "").trim() ||
        `Ficha tecnica ${String(root?.Item?.name || "Item")}`,
    };

    if (!root) {
      totals.errors += 1;
      results.push({
        ...baseRow,
        updatedSheets: 0,
        publishedSnapshots: 0,
        skipped: false,
        errors: 1,
        log: ["Ficha raiz nao encontrada ou nao elegivel para recálculo."],
      });
      continue;
    }

    try {
      const recalc = await recalcItemCostSheetTotals(db, rootSheetId);
      const updatedSheets = Number(recalc?.updatedSheets || 0);
      const publishedSnapshots = Number(recalc?.publishedSnapshots || 0);
      const skipped = updatedSheets === 0;

      totals.updated += updatedSheets;
      totals.publishedSnapshots += publishedSnapshots;
      if (skipped) totals.skipped += 1;

      const log = [
        `${updatedSheets} ficha(s) de variacao recalculada(s).`,
        `${publishedSnapshots} snapshot(s) ativo(s) republicado(s).`,
      ];

      results.push({
        ...baseRow,
        updatedSheets,
        publishedSnapshots,
        skipped,
        errors: 0,
        log,
      });
    } catch (error: any) {
      totals.errors += 1;
      results.push({
        ...baseRow,
        updatedSheets: 0,
        publishedSnapshots: 0,
        skipped: false,
        errors: 1,
        log: [String(error?.message || "Erro ao recalcular ficha de custo.")],
      });
    }
  }

  return { results, totals };
}
