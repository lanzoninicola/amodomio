/** Resolve the sheet impacts of all changed items with three shared reads.
 * The graph is request-scoped: cost edits are visible on the next request.
 */
export async function findAffectedCostSheetsForItems(db: any, itemIds: string[]) {
  const ids = [...new Set(itemIds.map(id => String(id || "").trim()).filter(Boolean))];
  const result = new Map<string, Set<string>>();
  if (!ids.length) return result;

  const [sheets, components, ingredients] = await Promise.all([
    db.itemCostSheet.findMany({
      select: { id: true, baseItemCostSheetId: true, itemId: true },
    }),
    db.itemCostSheetComponent.findMany({
      where: { OR: [{ type: "item", refId: { in: ids } }, { type: "recipeSheet" }] },
      select: { type: true, refId: true, itemCostSheetId: true },
    }),
    db.recipeIngredient.findMany({
      where: { ingredientItemId: { in: ids }, Recipe: { is: { status: "active" } } },
      select: { ingredientItemId: true, Recipe: { select: { itemId: true } } },
    }),
  ]);
  const sheetById = new Map<string, any>(sheets.map((sheet: any) => [sheet.id, sheet]));
  const rootsByItem = new Map<string, Set<string>>();
  const directByItem = new Map<string, Set<string>>();
  const dependents = new Map<string, Set<string>>();
  function add(index: Map<string, Set<string>>, key: string, value: string) {
    if (!key || !value) return;
    if (!index.has(key)) index.set(key, new Set());
    index.get(key)!.add(value);
  }
  for (const sheet of sheets) {
    if (!sheet.baseItemCostSheetId) add(rootsByItem, sheet.itemId, sheet.id);
  }
  for (const component of components) {
    const owner = sheetById.get(component.itemCostSheetId);
    if (!owner) continue;
    const rootId = owner.baseItemCostSheetId || owner.id;
    add(component.type === "item" ? directByItem : dependents, component.refId, rootId);
  }
  const recipeItemsByIngredient = new Map<string, Set<string>>();
  for (const ingredient of ingredients) {
    add(recipeItemsByIngredient, ingredient.ingredientItemId, ingredient.Recipe?.itemId);
  }
  for (const id of ids) {
    const queue = [...(directByItem.get(id) || [])];
    for (const itemId of [id, ...(recipeItemsByIngredient.get(id) || [])]) {
      queue.push(...(rootsByItem.get(itemId) || []));
    }
    const affected = new Set<string>();
    for (let index = 0; index < queue.length; index++) {
      const rootId = queue[index];
      if (affected.has(rootId)) continue;
      affected.add(rootId);
      queue.push(...(dependents.get(rootId) || []));
    }
    result.set(id, affected);
  }
  return result;
}
