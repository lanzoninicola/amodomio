import { describe, expect, it, vi } from "vitest";
vi.mock("./item-cost-snapshot.server", () => ({ resolveItemCostSnapshots: vi.fn() }));
vi.mock("./item-cost-sheet-recalc.server", () => ({
  roundItemCostSheetMoney: (n: number) => Number(n.toFixed(6)),
  calcItemCostSheetTotalCostAmount: (n: number, q: number, w: number) =>
    Number((n * q * (1 + w / 100)).toFixed(6)),
  getItemCostSheetItemSnapshot: vi.fn(),
  getRecipeCompositionCostSnapshot: vi.fn(),
  getItemCostSheetSnapshot: vi.fn(),
}));
import {
  getItemCostSheetItemSnapshot,
  getRecipeCompositionCostSnapshot,
  getItemCostSheetSnapshot,
} from "./item-cost-sheet-recalc.server";
import { createCostSheetFreshnessChecker } from "./item-cost-sheet-freshness.server";
function fixture() {
  const value = {
    itemVariationId: "v",
    unit: "KG",
    unitCostAmount: 10,
    quantity: 2,
    wastePerc: 10,
    totalCostAmount: 22,
    ItemVariation: { variationId: "size" },
  };
  const component = {
    type: "item",
    refId: "ingredient",
    ItemCostSheetVariationComponent: [value],
  };
  const sheets = [{ id: "root", itemVariationId: "v", costAmount: 22 }];
  const db = {
    itemCostSheet: { findMany: vi.fn().mockResolvedValue(sheets) },
    itemCostSheetComponent: {
      findMany: vi.fn().mockResolvedValue([component]),
    },
  };
  vi.mocked(getItemCostSheetItemSnapshot).mockResolvedValue({
    unitCostAmount: 10,
    unit: "KG",
  } as any);
  return {
    db,
    value,
    component,
    sheets,
    check: createCostSheetFreshnessChecker(db),
  };
}
describe("situação real dos custos", () => {
  it("confirma valores atuais sem depender de datas ou de histórico de reajustes", async () => {
    const { check, db } = fixture();
    expect(await check("root")).toMatchObject({ status: "current" });
    expect(Object.keys(db.itemCostSheet)).toEqual(["findMany"]);
  });
  it("detecta mudança no insumo mesmo que o total arredondado continue igual", async () => {
    const { check } = fixture();
    vi.mocked(getItemCostSheetItemSnapshot).mockResolvedValue({
      unitCostAmount: 12,
      unit: "KG",
    } as any);
    expect(await check("root")).toMatchObject({ status: "pending" });
  });
  it("detecta total desatualizado em uma variação derivada", async () => {
    const { check, sheets } = fixture();
    sheets.push({ id: "derived", itemVariationId: "other", costAmount: 1 });
    expect(await check("root")).toMatchObject({ status: "pending" });
  });
  it("detecta divergência de custo de receita", async () => {
    const { check, component } = fixture();
    component.type = "recipe";
    vi.mocked(getRecipeCompositionCostSnapshot).mockResolvedValue({
      unitCostAmount: 11,
    } as any);
    expect(await check("root")).toMatchObject({ status: "pending" });
  });
  it("não anuncia custo atualizado quando uma fonte falha", async () => {
    const { check } = fixture();
    vi.mocked(getItemCostSheetItemSnapshot).mockRejectedValue(
      new Error("unavailable")
    );
    expect(await check("root")).toMatchObject({ status: "unverified" });
  });
  it("diferencia ausência de composição de custo atualizado", async () => {
    const { check, db } = fixture();
    db.itemCostSheetComponent.findMany.mockResolvedValue([]);
    expect(await check("root")).toMatchObject({ status: "empty" });
  });
  it("não confirma componentes sem valores", async () => {
    const { check, component } = fixture();
    component.ItemCostSheetVariationComponent = [];
    expect(await check("root")).toMatchObject({ status: "unverified" });
  });
  it("verifica também a ficha vinculada e impede ciclos", async () => {
    const { check, component } = fixture();
    component.type = "recipeSheet";
    vi.mocked(getItemCostSheetSnapshot).mockResolvedValue({
      unitCostAmount: 10,
      sheet: { id: "root", baseItemCostSheetId: null },
    } as any);
    expect(await check("root")).toMatchObject({ status: "unverified" });
  });
  it("marca a ficha como pendente quando uma dependência precisa de recálculo", async () => {
    const { check, db, component } = fixture();
    const dependency = { ...component, type: "item" };
    component.type = "recipeSheet";
    db.itemCostSheetComponent.findMany.mockImplementation(
      async ({ where }: any) =>
        where.itemCostSheetId === "root" ? [component] : [dependency]
    );
    vi.mocked(getItemCostSheetSnapshot).mockResolvedValue({
      unitCostAmount: 10,
      sheet: { id: "dependency", baseItemCostSheetId: null },
    } as any);
    vi.mocked(getItemCostSheetItemSnapshot).mockResolvedValue({
      unitCostAmount: 12,
      unit: "KG",
    } as any);
    expect(await check("root")).toMatchObject({ status: "pending" });
  });
  it("uses page data for all visible roots without rereading each composition", async () => {
    const { db, sheets, component } = fixture();
    const check = createCostSheetFreshnessChecker(db, {
      rootIds: ["root", "second"],
      sheets: [...sheets, { id: "second", itemVariationId: "v", costAmount: 22 }],
      components: [
        { ...component, itemCostSheetId: "root" },
        { ...component, itemCostSheetId: "second" },
      ],
    });
    const before = vi.mocked(getItemCostSheetItemSnapshot).mock.calls.length;
    expect(await check("root")).toMatchObject({ status: "current" });
    expect(await check("second")).toMatchObject({ status: "current" });
    expect(db.itemCostSheet.findMany).not.toHaveBeenCalled();
    expect(db.itemCostSheetComponent.findMany).not.toHaveBeenCalled();
    expect(vi.mocked(getItemCostSheetItemSnapshot).mock.calls.length - before).toBe(1);
  });
  it("still queries dependencies absent from the page preload", async () => {
    const { db, sheets, component } = fixture();
    vi.mocked(getItemCostSheetSnapshot).mockResolvedValue({
      unitCostAmount: 10, sheet: { id: "dependency", baseItemCostSheetId: null },
    } as any);
    const check = createCostSheetFreshnessChecker(db, {
      rootIds: ["root"], sheets,
      components: [{ ...component, type: "recipeSheet", itemCostSheetId: "root" }],
    });
    expect(await check("root")).toMatchObject({ status: "current" });
    expect(db.itemCostSheetComponent.findMany).toHaveBeenCalledTimes(1);
    expect(db.itemCostSheet.findMany).toHaveBeenCalledTimes(1);
  });

});
