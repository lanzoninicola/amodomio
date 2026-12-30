import { resolveItemCostSnapshots } from "./item-cost-snapshot.server";

import {
  calcItemCostSheetTotalCostAmount,
  getItemCostSheetItemSnapshot,
  getItemCostSheetSnapshot,
  getRecipeCompositionCostSnapshot,
  roundItemCostSheetMoney,
} from "./item-cost-sheet-recalc.server";

export type CostSheetFreshness = {
  status: "current" | "pending" | "unverified" | "empty";
  detail: string;
  checkedAt: string;
};

// Compare values, never timestamps: editing a sheet is not proof of recalculation.
// The resolvers and rounding below are the same ones used by the real recalculation.
export function createCostSheetFreshnessChecker(
  db: any,
  initial?: {
    rootIds: string[];
    sheets: any[];
    components: any[];
    itemSnapshots?: Map<string, any>;
  }
) {
  const preloadedRoots = new Set(initial?.rootIds || []);
  const sheetsByRoot = new Map<string, any[]>();
  const componentsByRoot = new Map<string, any[]>();
  for (const sheet of initial?.sheets || []) {
    const rootId = sheet.baseItemCostSheetId || sheet.id;
    if (!sheetsByRoot.has(rootId)) sheetsByRoot.set(rootId, []);
    sheetsByRoot.get(rootId)!.push(sheet);
  }
  for (const component of initial?.components || []) {
    const rootId = component.itemCostSheetId;
    if (!componentsByRoot.has(rootId)) componentsByRoot.set(rootId, []);
    componentsByRoot.get(rootId)!.push(component);
  }
  // Shared ingredients are resolved once per page request, never across requests.
  const snapshots = new Map<string, Promise<any>>(
    [...(initial?.itemSnapshots || [])].map(([key, value]) => [key, Promise.resolve(value)])
  );
  function snapshot<T>(key: string, load: () => Promise<T>): Promise<T> {
    if (!snapshots.has(key)) snapshots.set(key, load());
    return snapshots.get(key)!;
  }
  const completed = new Map<string, CostSheetFreshness>();
  async function check(
    rootId: string,
    ancestors = new Set<string>()
  ): Promise<CostSheetFreshness> {
    const checkedAt = new Date().toISOString();
    const result = (status: CostSheetFreshness["status"], detail: string) => ({
      status,
      detail,
      checkedAt,
    });
    if (ancestors.has(rootId))
      return result("unverified", "Há uma dependência circular entre fichas.");
    if (completed.has(rootId)) return completed.get(rootId)!;
    const task = (async () => {
      try {
        const sheets = preloadedRoots.has(rootId)
          ? sheetsByRoot.get(rootId) || []
          : await db.itemCostSheet.findMany({
              where: { OR: [{ id: rootId }, { baseItemCostSheetId: rootId }] },
              select: { id: true, itemVariationId: true, costAmount: true },
            });
        if (!sheets.length)
          return result("unverified", "Ficha não encontrada.");
        const components = preloadedRoots.has(rootId)
          ? componentsByRoot.get(rootId) || []
          : await db.itemCostSheetComponent.findMany({
              where: { itemCostSheetId: rootId },
              include: {
                ItemCostSheetVariationComponent: {
                  include: { ItemVariation: { select: { variationId: true } } },
                },
              },
            });
        if (!components.length)
          return result("empty", "Sem composição para verificar.");
        const path = new Set(ancestors).add(rootId);
        let pending = false;
        const totals = new Map(
          sheets.map((sheet: any) => [sheet.itemVariationId, 0])
        );
        for (const component of components) {
          const values = component.ItemCostSheetVariationComponent || [];
          if (!values.length)
            return result(
              "unverified",
              "Há componentes sem valores cadastrados por variação."
            );
          for (const value of values) {
            if (!totals.has(value.itemVariationId)) continue;
            let unitCost = Number(value.unitCostAmount || 0);
            let total = Number(value.totalCostAmount || 0);
            if (["item", "recipe", "recipeSheet"].includes(component.type)) {
              if (!component.refId)
                return result(
                  "unverified",
                  "Há um componente sem vínculo de origem."
                );
              if (component.type === "recipeSheet") {
                const linked = await snapshot(
                  `sheet:${component.refId}:${value.itemVariationId}`,
                  () =>
                    getItemCostSheetSnapshot(
                      db,
                      component.refId,
                      value.itemVariationId
                    )
                );
                const dependency = await check(
                  linked.sheet.baseItemCostSheetId || linked.sheet.id,
                  path
                );
                if (
                  dependency.status === "unverified" ||
                  dependency.status === "empty"
                )
                  return result(
                    "unverified",
                    "Não foi possível verificar uma ficha vinculada."
                  );
                pending ||= dependency.status === "pending";
                unitCost = linked.unitCostAmount;
              } else if (component.type === "recipe") {
                unitCost = (
                  await snapshot(
                    `recipe:${component.refId}:${value.itemVariationId}`,
                    () =>
                      getRecipeCompositionCostSnapshot(
                        db,
                        component.refId,
                        value.itemVariationId
                      )
                  )
                ).unitCostAmount;
              } else {
                const variationId = value.ItemVariation?.variationId || null;
                const item = await snapshot(
                  `item:${component.refId}:${variationId}`,
                  () =>
                    getItemCostSheetItemSnapshot(db, component.refId, {
                      variationId,
                    })
                );
                unitCost = item.unitCostAmount;
                pending ||= item.unit !== value.unit;
              }
              total = calcItemCostSheetTotalCostAmount(
                unitCost,
                Number(value.quantity || 0),
                Number(value.wastePerc || 0)
              );
              pending ||=
                roundItemCostSheetMoney(unitCost) !==
                  Number(value.unitCostAmount || 0) ||
                total !== Number(value.totalCostAmount || 0);
            }
            totals.set(
              value.itemVariationId,
              Number(totals.get(value.itemVariationId)) + total
            );
          }
        }
        for (const sheet of sheets) {
          pending ||=
            roundItemCostSheetMoney(
              Number(totals.get(sheet.itemVariationId))
            ) !== Number(sheet.costAmount || 0);
        }
        return pending
          ? result(
              "pending",
              "Os custos gravados diferem das fontes atuais ou há uma ficha vinculada pendente. Recalcule a composição."
            )
          : result(
              "current",
              "Custos dos componentes e totais de todas as variações conferem com as fontes atuais."
            );
      } catch (error) {
        console.error("[cost-sheet-freshness] Verification failed", {
          rootId,
          error,
        });
        return result(
          "unverified",
          "Não foi possível conferir os custos. Consulte os vínculos da composição e tente novamente."
        );
      }
    })();
    const verified = await task;
    completed.set(rootId, verified);
    return verified;
  }
  return (rootId: string) => check(rootId);
}


export async function preloadFreshnessItemSnapshots(db: any, components: any[]) {
  const requests = new Map<string, { itemId: string; variationId: string | null }>();
  for (const component of components) {
    if (component.type !== "item" || !component.refId) continue;
    for (const value of component.ItemCostSheetVariationComponent || []) {
      const variationId = value.ItemVariation?.variationId || null;
      requests.set(`${component.refId}:${variationId || ""}`, { itemId: component.refId, variationId });
    }
  }
  const snapshots = new Map<string, any>();
  if (!requests.size) return snapshots;
  const [costs, items] = await Promise.all([
    resolveItemCostSnapshots({ db, requests: [...requests.values()] }),
    db.item.findMany({
      where: { id: { in: [...new Set([...requests.values()].map(request => request.itemId))] } },
      select: { id: true, name: true, classification: true, purchaseUm: true, consumptionUm: true },
    }),
  ]);
  const itemsById = new Map<string, any>(items.map((item: any) => [item.id, item]));
  for (const [key, request] of requests) {
    const item = itemsById.get(request.itemId);
    const cost = costs.get(key);
    if (!item || !cost) continue; // Keep the ordinary resolver's missing-source error.
    snapshots.set(`item:${key}`, {
      item,
      unit: item.consumptionUm || item.purchaseUm || null,
      unitCostAmount: Number(cost.avgUnitCostAmount || cost.lastUnitCostAmount || 0),
    });
  }
  return snapshots;
}
