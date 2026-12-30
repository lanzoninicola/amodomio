import { beforeEach, describe, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({
  sheets: vi.fn(),
  components: vi.fn(),
  recalc: vi.fn(),
  sync: vi.fn(),
  transaction: vi.fn(),
  stage: vi.fn(),
}));
vi.mock("~/lib/prisma/client.server", () => ({
  default: {
    itemCostSheet: { findMany: m.sheets },
    itemCostSheetComponent: { findMany: m.components },
    $transaction: m.transaction,
  },
}));
vi.mock("./item-cost-sheet-recalc.server", () => ({
  recalcItemCostSheetTotals: m.recalc,
}));
vi.mock("./menu-item-cost-sync.server", () => ({
  syncMenuItemCostsForItems: m.sync,
}));
vi.mock("./weekly-cost-delivery.server", () => ({ runWeeklyStage: m.stage }));
import {
  orderWeeklyCostSheets,
  recalculateWeeklyCostSheets,
} from "./weekly-cost-recalculation.server";
const sheets = [
  { id: "pizza", itemId: "i1", isActive: true, baseItemCostSheetId: null },
  { id: "sauce", itemId: "i2", isActive: true, baseItemCostSheetId: null },
  { id: "old", itemId: "i1", isActive: false, baseItemCostSheetId: null },
];
describe("weekly sheet recalculation", () => {
  beforeEach(() => vi.resetAllMocks());
  it("orders linked preparations before products and skips inactive roots", () => {
    expect(
      orderWeeklyCostSheets(sheets, [
        { itemCostSheetId: "pizza", type: "recipeSheet", refId: "sauce" },
      ])
    ).toEqual(["sauce", "pizza"]);
  });
  it("also orders item references to semi-finished preparations", () => {
    expect(
      orderWeeklyCostSheets(sheets, [
        { itemCostSheetId: "pizza", type: "item", refId: "i2" },
      ])
    ).toEqual(["sauce", "pizza"]);
  });
  it("fails cycles and missing dependencies before writes", () => {
    expect(() =>
      orderWeeklyCostSheets(sheets, [
        { itemCostSheetId: "pizza", type: "recipeSheet", refId: "sauce" },
        { itemCostSheetId: "sauce", type: "recipeSheet", refId: "pizza" },
      ])
    ).toThrow("Circular");
    expect(() =>
      orderWeeklyCostSheets(sheets, [
        { itemCostSheetId: "pizza", type: "recipeSheet", refId: "missing" },
      ])
    ).toThrow("missing");
  });
  it("allows a purchased item in its own sheet while ordering its consumers", () => {
    expect(orderWeeklyCostSheets(sheets, [
      { itemCostSheetId: "pizza", type: "item", refId: "i2" },
      { itemCostSheetId: "sauce", type: "item", refId: "i2" },
    ])).toEqual(["sauce", "pizza"]);
  });
  it("still rejects item dependency cycles between distinct sheets", () => {
    expect(() => orderWeeklyCostSheets(sheets, [
      { itemCostSheetId: "pizza", type: "item", refId: "i2" },
      { itemCostSheetId: "sauce", type: "item", refId: "i1" },
    ])).toThrow("Circular");
  });
  it("recalculates groups transactionally with strict dependencies, then syncs costs", async () => {
    m.sheets.mockResolvedValue(sheets);
    m.components.mockResolvedValue([]);
    m.stage.mockImplementation((_key, work) => work());
    m.transaction.mockImplementation((work) => work("tx"));
    m.recalc.mockResolvedValue({ updatedSheets: 3, publishedSnapshots: 2 });
    m.sync.mockResolvedValue({ updatedMenuItems: ["m1"] });
    expect(await recalculateWeeklyCostSheets()).toEqual({
      rootSheets: 2,
      updatedSheets: 6,
      publishedSnapshots: 4,
      updatedProducts: 1,
      failures: [],
    });
    expect(m.recalc).toHaveBeenCalledWith("tx", "pizza", {
      strictDependencies: true,
    });
    expect(m.sync.mock.calls[0][0].itemIds).toEqual(["i1", "i2"]);
  });
  it("keeps going and reports when one sheet fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    m.sheets.mockResolvedValue(sheets);
    m.components.mockResolvedValue([]);
    m.stage.mockImplementation((_key, work) => work());
    m.transaction.mockImplementation((work) => work("tx"));
    m.recalc
      .mockRejectedValueOnce(new Error("broken"))
      .mockResolvedValue({ updatedSheets: 3 });
    m.sync.mockResolvedValue({ updatedMenuItems: [] });
    expect(await recalculateWeeklyCostSheets()).toMatchObject({
      updatedSheets: 3,
      failures: [{ step: "ficha pizza", error: "broken" }],
    });
    expect(m.sync).toHaveBeenCalled();
  });

it("uses rerun claims instead of reusing the completed weekly recalculations", async () => {
  m.sheets.mockResolvedValue(sheets);
  m.components.mockResolvedValue([]);
  m.stage.mockImplementation((_key, work) => work());
  m.transaction.mockImplementation((work) => work("tx"));
  m.recalc.mockResolvedValue({ updatedSheets: 1 });
  m.sync.mockResolvedValue({ updatedMenuItems: [] });
  await recalculateWeeklyCostSheets(new Date("2026-12-27T12:00:00Z"), undefined, "rerun-job");
  expect(m.stage.mock.calls.map(([key]) => key)).toEqual([
    "rerun-job:recalculate:pizza", "rerun-job:recalculate:sauce",
  ]);
});

});
