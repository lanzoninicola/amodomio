import prisma from "~/lib/prisma/client.server";
import { recalcItemCostSheetTotals } from "./item-cost-sheet-recalc.server";
import { syncMenuItemCostsForItems } from "./menu-item-cost-sync.server";
import {
  runWeeklyStage,
  type WeeklyCostFailure,
} from "./weekly-cost-delivery.server";
import { weeklyCostPeriod } from "./weekly-cost-review.server";

type Sheet = {
  id: string;
  baseItemCostSheetId: string | null;
  itemId: string;
  isActive: boolean;
};
type Component = {
  itemCostSheetId: string;
  type: string;
  refId: string | null;
};

export function orderWeeklyCostSheets(
  sheets: Sheet[],
  components: Component[]
) {
  const byId = new Map(sheets.map((sheet) => [sheet.id, sheet]));
  const roots = sheets.filter(
    (sheet) =>
      !sheet.baseItemCostSheetId &&
      sheets.some(
        (candidate) =>
          candidate.isActive &&
          (candidate.id === sheet.id ||
            candidate.baseItemCostSheetId === sheet.id)
      )
  );
  const rootIds = new Set(roots.map((sheet) => sheet.id));
  const visited = new Set<string>();
  const visiting = new Set<string>();
  const ordered: string[] = [];
  function visit(id: string) {
    if (visited.has(id)) return;
    if (visiting.has(id)) throw new Error("Circular cost sheet dependency");
    visiting.add(id);
    for (const component of components.filter(
      (row) => row.itemCostSheetId === id
    )) {
      if (component.type === "recipeSheet" && component.refId) {
        const dependency = byId.get(component.refId);
        const root = dependency?.baseItemCostSheetId || dependency?.id;
        if (!root || !rootIds.has(root))
          throw new Error("Inactive or missing linked cost sheet");
        visit(root);
      }
      if (component.type === "item" && component.refId) {
        for (const dependency of roots.filter(
          // A purchased ingredient can have a sheet composed from that same
          // item. Its purchase cost is an input, not a dependency on itself.
          (root) => root.itemId === component.refId && root.id !== id
        ))
          visit(dependency.id);
      }
    }
    visiting.delete(id);
    visited.add(id);
    ordered.push(id);
  }
  for (const root of roots) visit(root.id);
  return ordered;
}

export type WeeklyCostProgress = {
  phase: "recalculation" | "sync";
  completed: number;
  total: number;
  failed: number;
  currentSheet: string | null;
};

export async function recalculateWeeklyCostSheets(
  now = new Date(),
  onProgress?: (progress: WeeklyCostProgress) => Promise<void>,
  stageKey?: string
) {
  const week = stageKey ?? weeklyCostPeriod(now).start.toISOString();
  const sheets = await prisma.itemCostSheet.findMany({
    select: {
      id: true,
      name: true,
      baseItemCostSheetId: true,
      itemId: true,
      isActive: true,
    },
  });
  const components = await prisma.itemCostSheetComponent.findMany({
    where: { type: { in: ["recipeSheet", "item", "recipe"] } },
    select: { itemCostSheetId: true, type: true, refId: true },
  });
  const recipeIds = components
    .filter((row) => row.type === "recipe" && row.refId)
    .map((row) => row.refId!);
  const ingredients = recipeIds.length
    ? await prisma.recipeIngredient.findMany({
        where: { recipeId: { in: recipeIds } },
        select: { recipeId: true, ingredientItemId: true },
      })
    : [];
  for (const component of [...components]) {
    if (component.type !== "recipe") continue;
    for (const ingredient of ingredients.filter(
      (row) => row.recipeId === component.refId
    )) {
      if (ingredient.ingredientItemId)
        components.push({
          itemCostSheetId: component.itemCostSheetId,
          type: "item",
          refId: ingredient.ingredientItemId,
        });
    }
  }
  const failures: WeeklyCostFailure[] = [];
  const fail = (step: string, error: unknown) => {
    console.error("[weekly-cost-job] Step failed", { step, error });
    failures.push({
      step,
      error: error instanceof Error ? error.message : String(error),
    });
  };
  // Validate the complete dependency ordering before making any write. An
  // invalid graph skips the recalculation, but costs still sync and report.
  let roots: string[] = [];
  try {
    roots = orderWeeklyCostSheets(sheets, components);
  } catch (error) {
    fail("dependências das fichas", error);
  }
  let updatedSheets = 0;
  let publishedSnapshots = 0;
  let completed = 0;
  const progress = (
    phase: WeeklyCostProgress["phase"],
    currentSheet: string | null = null
  ) =>
    onProgress?.({
      phase,
      currentSheet,
      completed,
      total: roots.length,
      failed: failures.length,
    });
  await progress("recalculation");
  for (const root of roots) {
    await progress(
      "recalculation",
      sheets.find((sheet) => sheet.id === root)?.name ?? null
    );
    try {
      const result = await runWeeklyStage(
        `${week}:recalculate:${root}`,
        async () => {
          const recalculated = await prisma.$transaction(
            (tx) =>
              recalcItemCostSheetTotals(tx, root, { strictDependencies: true }),
            { maxWait: 10_000, timeout: 60_000 }
          );
          return {
            updatedSheets: recalculated.updatedSheets,
            publishedSnapshots: recalculated.publishedSnapshots ?? 0,
          };
        },
        { retryable: true }
      );
      updatedSheets += Number(result.updatedSheets);
      publishedSnapshots += Number(result.publishedSnapshots);
    } catch (error) {
      fail(`ficha ${root}`, error);
    }
    completed++;
    await progress("recalculation");
  }
  // No claim: syncing is safe to repeat and must see sheets fixed on a retry.
  let updatedProducts = 0;
  await progress("sync");
  try {
    const result = await syncMenuItemCostsForItems({
      db: prisma,
      itemIds: [
        ...new Set(
          sheets.filter((sheet) => sheet.isActive).map((sheet) => sheet.itemId)
        ),
      ],
      updatedBy: "system:weekly-cost-review",
    });
    updatedProducts = result.updatedMenuItems.length;
  } catch (error) {
    fail("sincronização do cardápio", error);
  }
  return {
    rootSheets: roots.length,
    updatedSheets,
    publishedSnapshots,
    updatedProducts,
    failures,
  };
}
