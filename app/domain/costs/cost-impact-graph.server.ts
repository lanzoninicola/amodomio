export type CostImpactGraph = {
  sourceItemId: string;
  affectedRecipeIds: string[];
  affectedItemCostSheetIds: string[];
  affectedItemIds: string[];
  affectedMenuItemIds: string[];
};

export async function buildCostImpactGraphForItem(
  db: any,
  itemId: string,
  options: { activeSheetsOnly?: boolean } = {}
): Promise<CostImpactGraph> {
  const sourceItemId = String(itemId || "").trim();
  if (!sourceItemId) {
    return {
      sourceItemId: "",
      affectedRecipeIds: [],
      affectedItemCostSheetIds: [],
      affectedItemIds: [],
      affectedMenuItemIds: [],
    };
  }

  const activeSheetWhere = options.activeSheetsOnly
    ? {
        OR: [
          { isActive: true, ItemVariation: { deletedAt: null } },
          {
            derivedItemCostSheet: {
              some: {
                isActive: true,
                ItemVariation: { deletedAt: null },
              },
            },
          },
        ],
      }
    : {};

  const affectedRecipeIds = new Set<string>();
  const affectedItemCostSheetIds = new Set<string>();
  const affectedItemIds = new Set<string>([sourceItemId]);
  const affectedMenuItemIds = new Set<string>();

  const directRecipes = await db.recipeIngredient.findMany({
    where: {
      ingredientItemId: sourceItemId,
      Recipe: { is: { status: "active" } },
    },
    select: { recipeId: true },
  });
  for (const row of directRecipes) {
    const recipeId = String(row.recipeId || "").trim();
    if (recipeId) affectedRecipeIds.add(recipeId);
  }

  if (affectedRecipeIds.size > 0) {
    const recipes = await db.recipe.findMany({
      where: { id: { in: Array.from(affectedRecipeIds) } },
      select: { id: true, itemId: true },
    });
    for (const recipe of recipes) {
      const recipeItemId = String(recipe.itemId || "").trim();
      if (recipeItemId) affectedItemIds.add(recipeItemId);
    }
  }

  const baseSheetsByItem = await db.itemCostSheet.findMany({
    where: {
      itemId: { in: Array.from(affectedItemIds) },
      baseItemCostSheetId: null,
      ...activeSheetWhere,
    },
    select: { id: true },
  });
  const directItemComponents = await db.itemCostSheetComponent.findMany({
    where: {
      type: "item",
      refId: sourceItemId,
      ...(options.activeSheetsOnly ? { ItemCostSheet: activeSheetWhere } : {}),
    },
    select: {
      itemCostSheetId: true,
      ItemCostSheet: {
        select: {
          id: true,
          baseItemCostSheetId: true,
          itemId: true,
        },
      },
    },
  });
  const sheetQueue = baseSheetsByItem
    .map((row: any) => String(row.id || "").trim())
    .filter(Boolean);
  for (const component of directItemComponents) {
    const rootSheetId = String(
      component.ItemCostSheet?.baseItemCostSheetId ||
        component.ItemCostSheet?.id ||
        component.itemCostSheetId ||
        ""
    ).trim();
    const affectedItemId = String(component.ItemCostSheet?.itemId || "").trim();
    if (rootSheetId) sheetQueue.push(rootSheetId);
    if (affectedItemId) affectedItemIds.add(affectedItemId);
  }

  while (sheetQueue.length > 0) {
    const rootSheetId = sheetQueue.shift() as string;
    if (!rootSheetId || affectedItemCostSheetIds.has(rootSheetId)) continue;
    affectedItemCostSheetIds.add(rootSheetId);

    const dependents = await db.itemCostSheetComponent.findMany({
      where: {
        type: "recipeSheet",
        refId: rootSheetId,
        ...(options.activeSheetsOnly
          ? { ItemCostSheet: activeSheetWhere }
          : {}),
      },
      select: { itemCostSheetId: true },
    });

    for (const dep of dependents) {
      const dependentSheetId = String(dep.itemCostSheetId || "").trim();
      if (!dependentSheetId) continue;

      const dependentSheet = await db.itemCostSheet.findUnique({
        where: { id: dependentSheetId },
        select: { id: true, baseItemCostSheetId: true, itemId: true },
      });
      const dependentRootSheetId = String(
        dependentSheet?.baseItemCostSheetId || dependentSheet?.id || ""
      ).trim();
      const dependentItemId = String(dependentSheet?.itemId || "").trim();

      if (dependentItemId) affectedItemIds.add(dependentItemId);
      if (
        dependentRootSheetId &&
        !affectedItemCostSheetIds.has(dependentRootSheetId)
      ) {
        sheetQueue.push(dependentRootSheetId);
      }
    }
  }

  // Compat layer: o pipeline de impacto ainda expõe ids legados de MenuItem
  // para telas antigas de margem/preço que ainda não foram migradas.
  const menuItems = await db.menuItem.findMany({
    where: { itemId: { in: Array.from(affectedItemIds) } },
    select: { id: true },
  });
  for (const menuItem of menuItems) {
    const menuItemId = String(menuItem.id || "").trim();
    if (menuItemId) affectedMenuItemIds.add(menuItemId);
  }

  return {
    sourceItemId,
    affectedRecipeIds: Array.from(affectedRecipeIds),
    affectedItemCostSheetIds: Array.from(affectedItemCostSheetIds),
    affectedItemIds: Array.from(affectedItemIds),
    affectedMenuItemIds: Array.from(affectedMenuItemIds),
  };
}
