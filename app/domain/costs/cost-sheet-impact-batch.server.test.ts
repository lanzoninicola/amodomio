import { describe, expect, it, vi } from "vitest";
import { findAffectedCostSheetsForItems } from "./cost-sheet-impact-batch.server";
import { buildCostImpactGraphForItem } from "./cost-impact-graph.server";

function fixture() {
  const sheets = [
    { id: "base", baseItemCostSheetId: null, itemId: "dough" },
    { id: "pizza", baseItemCostSheetId: null, itemId: "pizza-item" },
    { id: "pizza-small", baseItemCostSheetId: "pizza", itemId: "pizza-item" },
    { id: "combo", baseItemCostSheetId: null, itemId: "combo-item" },
    { id: "unrelated", baseItemCostSheetId: null, itemId: "other" },
  ];
  const components = [
    { type: "item", refId: "box", itemCostSheetId: "pizza-small" },
    { type: "recipeSheet", refId: "base", itemCostSheetId: "pizza" },
    { type: "recipeSheet", refId: "pizza", itemCostSheetId: "combo" },
    { type: "recipeSheet", refId: "combo", itemCostSheetId: "base" },
  ];
  const recipe = { id: "recipe", itemId: "dough" };
  const db = {
    recipeIngredient: { findMany: vi.fn(async ({ where }: any) => {
      const ids = where.ingredientItemId.in || [where.ingredientItemId];
      return ids.includes("flour") ? [{ ingredientItemId: "flour", recipeId: recipe.id, Recipe: recipe }] : [];
    }) },
    recipe: { findMany: vi.fn(async () => [recipe]) },
    itemCostSheet: {
      findMany: vi.fn(async ({ where }: any) => where ? sheets.filter(s => !s.baseItemCostSheetId && where.itemId.in.includes(s.itemId)) : sheets),
      findUnique: vi.fn(async ({ where }: any) => sheets.find(s => s.id === where.id)),
    },
    itemCostSheetComponent: { findMany: vi.fn(async ({ where }: any) => where.OR
      ? components
      : components.filter(c => c.type === where.type && c.refId === where.refId).map(c => ({ ...c, ItemCostSheet: sheets.find(s => s.id === c.itemCostSheetId) }))) },
    menuItem: { findMany: vi.fn(async () => []) },
  };
  return db;
}
describe("batch sheet impacts", () => {
  it("preserves the existing graph for ingredients, packaging, own sheets, cycles and unrelated items", async () => {
    const db = fixture();
    const ids = ["flour", "box", "pizza-item", "missing"];
    const batch = await findAffectedCostSheetsForItems(db, ids);
    // The number of reads is independent of the number of source items/dependencies.
    expect(db.itemCostSheet.findMany).toHaveBeenCalledTimes(1);
    expect(db.itemCostSheetComponent.findMany).toHaveBeenCalledTimes(1);
    expect(db.recipeIngredient.findMany).toHaveBeenCalledTimes(1);
    expect(db.menuItem.findMany).not.toHaveBeenCalled();
    expect(db.recipeIngredient.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ Recipe: { is: { status: "active" } } }) }));
    for (const id of ids) {
      const legacy = await buildCostImpactGraphForItem(db, id);
      expect([...(batch.get(id) || [])].sort()).toEqual(legacy.affectedItemCostSheetIds.sort());
    }
    expect(batch.get("flour")).toEqual(new Set(["base", "pizza", "combo"]));
    expect(batch.get("missing")?.size).toBe(0);
  });
  it("skips all reads for an empty source list", async () => {
    const db = fixture();
    expect(await findAffectedCostSheetsForItems(db, [])).toEqual(new Map());
    expect(db.itemCostSheet.findMany).not.toHaveBeenCalled();
  });
});
