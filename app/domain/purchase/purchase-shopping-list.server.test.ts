import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ find: vi.fn(), create: vi.fn() }));
vi.mock("~/domain/item/item.prisma.entity.server", () => ({
  itemPrismaEntity: {
    client: {
      item: { findMany: mocks.find },
      purchaseShoppingList: { create: mocks.create },
    },
  },
}));
vi.mock("~/domain/item/item-units.server", () => ({
  getAvailableItemUnits: async () => ["UN"],
}));
import {
  createMobilePurchaseList,
  listMobilePurchaseCatalog,
} from "./purchase-shopping-list.server";
beforeEach(() => {
  vi.clearAllMocks();
  mocks.find.mockResolvedValue([
    {
      id: "p",
      name: "Produto",
      purchaseUm: "KG",
      ItemUnit: [],
      StockMovement: [{ Supplier: { id: "s", name: "Fornecedor" } }],
    },
  ]);
});
it("uses only non-deleted stock entries for supplier discovery", async () => {
  const catalog = await listMobilePurchaseCatalog();
  expect(catalog[0].suppliers).toEqual([{ id: "s", name: "Fornecedor" }]);
  expect(mocks.find.mock.calls[0][0].select.StockMovement.where).toEqual({
    direction: "entry",
    deletedAt: null,
    supplierId: { not: null },
  });
});
it.each([
  [{ itemId: "p", quantity: 0, unit: "KG" }],
  [{ itemId: "p", quantity: 1, unit: "INVALID" }],
  [{ itemId: "missing", quantity: 1, unit: "KG" }],
  [
    { itemId: "p", quantity: 1, unit: "KG" },
    { itemId: "p", quantity: 2, unit: "KG" },
  ],
])(
  "rejects invalid selections before creating a list: %j",
  async (...items) => {
    await expect(createMobilePurchaseList("Compras", items)).rejects.toThrow();
    expect(mocks.create).not.toHaveBeenCalled();
  }
);
it("saves quantities and units for valid items", async () => {
  await createMobilePurchaseList("Compras", [
    { itemId: "p", quantity: 0.5, unit: "KG" },
  ]);
  expect(mocks.create.mock.calls[0][0].data.Items.createMany.data).toEqual([
    { itemId: "p", quantity: 0.5, unit: "KG" },
  ]);
});

it("defaults to UN while keeping original entry units and each supplier's latest unit", async () => {
  mocks.find.mockResolvedValue([{
    id: "p", name: "Produto", purchaseUm: "KG", consumptionUm: "G", ItemUnit: [],
    StockMovement: [
      { quantityUnit: " cx ", movementUnit: "KG", Supplier: { id: "s", name: "Fornecedor" } },
      { quantityUnit: "FD", Supplier: { id: "other", name: "Outro" } },
      { quantityUnit: "UN", Supplier: { id: "s", name: "Fornecedor" } },
    ],
  }]);
  const [item] = await listMobilePurchaseCatalog();
  expect(item.defaultUnit).toBe("UN");
  expect(item.supplierUnits).toEqual({ s: "CX", other: "FD" });
  expect(item.unitOptions).toEqual(expect.arrayContaining(["CX", "FD", "UN"]));
  expect(item.suppliers).toHaveLength(2);
  await createMobilePurchaseList("Compras", [{ itemId: "p", quantity: 2, unit: "CX" }]);
  expect(mocks.create).toHaveBeenCalled();
});
it("defaults to UN regardless of movement and item units", async () => {
  mocks.find.mockResolvedValue([{ id: "p", name: "Produto", purchaseUm: "KG", ItemUnit: [],
    StockMovement: [{ movementUnit: "CX", Supplier: null }] }]);
  expect((await listMobilePurchaseCatalog())[0].defaultUnit).toBe("UN");
  mocks.find.mockResolvedValue([{ id: "p", name: "Produto", purchaseUm: "KG", ItemUnit: [], StockMovement: [] }]);
  expect((await listMobilePurchaseCatalog())[0].defaultUnit).toBe("UN");
});

it("keeps the latest imported product name for each supplier", async () => {
  mocks.find.mockResolvedValue([{ id: "p", name: "Produto interno", ItemUnit: [], StockMovement: [
    { Supplier: { id: "s", name: "Fornecedor" }, ImportLine: { ingredientName: "Produto fornecedor CX 12" } },
    { Supplier: { id: "s", name: "Fornecedor" }, ImportLine: { ingredientName: "Nome antigo" } },
    { Supplier: { id: "other", name: "Outro" }, metadata: { ingredientName: "Produto outro" } },
  ] }]);
  const [item] = await listMobilePurchaseCatalog();
  expect(item.name).toBe("Produto interno");
  expect(item.supplierNames).toEqual({ s: "Produto fornecedor CX 12", other: "Produto outro" });
});
it("shows the latest cost per supplier from the reference variation with its recorded unit", async () => {
  mocks.find.mockResolvedValue([{
    id: "p", name: "Produto", ItemUnit: [],
    StockMovement: [{ Supplier: { id: "s", name: "Fornecedor" } }],
    ItemVariation: [
      { isReference: false, ItemCostVariationHistory: [{ costAmount: 999, metadata: { supplierName: "Ignorar" } }] },
      { isReference: true, ItemCostVariationHistory: [
        { costAmount: 25, unit: "CX", validFrom: "2027-01-01", metadata: { supplierName: "Fornecedor", supplierId: "s" } },
        { costAmount: 20, unit: "KG", createdAt: "2026-12-30", metadata: { supplierName: "Outro" } },
        { costAmount: 22, unit: "CX", metadata: { supplierName: "FORNECEDOR" } },
        { costAmount: null, metadata: { supplierName: "Sem custo" } },
      ] },
    ],
  }]);
  expect((await listMobilePurchaseCatalog())[0].supplierCosts).toEqual([
    { supplierId: "s", supplierName: "Fornecedor", costAmount: 25, unit: "CX", date: "2027-01-01" },
    { supplierId: null, supplierName: "Outro", costAmount: 20, unit: "KG", date: "2026-12-30" },
  ]);
});
