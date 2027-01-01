import { getAvailableItemUnits } from "~/domain/item/item-units.server";
import { itemPrismaEntity } from "~/domain/item/item.prisma.entity.server";

export async function listMobilePurchaseLists() {
  const db = itemPrismaEntity.client as any;
  return db.purchaseShoppingList.findMany({
    where: { status: "open" },
    orderBy: { createdAt: "desc" },
    include: {
      Items: {
        select: { id: true, purchased: true },
      },
    },
  });
}

export async function listMobilePurchaseCatalog() {
  const db = itemPrismaEntity.client as any;
  const [items, globalUnits] = await Promise.all([
    db.item.findMany({
      where: { active: true, canPurchase: true },
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        classification: true,
        comparisonFamilyId: true,
        ComparisonFamily: { select: { id: true, name: true, comparisonUnit: true } },
        Brand: { select: { name: true } },
        purchaseUm: true,
        consumptionUm: true,
        ItemUnit: { select: { unitCode: true } },
        ItemVariation: {
          where: { deletedAt: null },
          orderBy: { createdAt: "asc" },
          select: {
            isReference: true,
            ItemCostVariationHistory: {
              orderBy: [{ validFrom: "desc" }, { createdAt: "desc" }],
              take: 90,
              select: { costAmount: true, unit: true, validFrom: true, createdAt: true, metadata: true },
            },
          },
        },
        StockMovement: {
          where: {
            direction: "entry",
            deletedAt: null,
            supplierId: { not: null },
          },
          orderBy: [{ movementAt: { sort: "desc", nulls: "last" } }, { appliedAt: "desc" }, { id: "desc" }],
          select: { quantityUnit: true, movementUnit: true, metadata: true, ImportLine: { select: { ingredientName: true } }, Supplier: { select: { id: true, name: true } } },
        },
      },
    }),
    getAvailableItemUnits(),
  ]);

  return items.map((item: any) => {
    const normalizeUnit = (unit: unknown) => String(unit || "").trim().toUpperCase();
    const movementUnits = item.StockMovement.map((movement: any) =>
      normalizeUnit(movement.quantityUnit) || normalizeUnit(movement.movementUnit)
    ).filter(Boolean);
    const supplierUnits: Record<string, string> = {};
    const supplierNames: Record<string, string> = {};
    for (const movement of item.StockMovement) {
      const supplierName = String(movement.ImportLine?.ingredientName || movement.metadata?.ingredientName || "").trim();
      if (movement.Supplier && supplierName && !supplierNames[movement.Supplier.id]) {
        supplierNames[movement.Supplier.id] = supplierName;
      }
      const unit = normalizeUnit(movement.quantityUnit) || normalizeUnit(movement.movementUnit);
      if (movement.Supplier && unit && !supplierUnits[movement.Supplier.id]) {
        supplierUnits[movement.Supplier.id] = unit;
      }
    }
    const variations = item.ItemVariation || [];
    const primaryVariation = variations.find((variation: any) => variation.isReference) || variations[0];
    const supplierCosts: Array<{ supplierId: string | null; supplierName: string; costAmount: number; unit: string | null; date: Date | string | null }> = [];
    const seenSuppliers = new Set<string>();
    for (const row of primaryVariation?.ItemCostVariationHistory || []) {
      const supplierName = String(row.metadata?.supplierName || "").trim();
      const key = supplierName.toLocaleLowerCase("pt-BR");
      if (!supplierName || seenSuppliers.has(key)) continue;
      if (row.costAmount == null || !Number.isFinite(Number(row.costAmount))) continue;
      seenSuppliers.add(key);
      const supplier = item.StockMovement.find((movement: any) =>
        movement.Supplier && (movement.Supplier.id === row.metadata?.supplierId ||
          movement.Supplier.name.trim().toLocaleLowerCase("pt-BR") === key)
      )?.Supplier;
      supplierCosts.push({
        supplierId: supplier?.id || null,
        supplierName,
        costAmount: Number(row.costAmount),
        unit: normalizeUnit(row.unit) || null,
        date: row.validFrom || row.createdAt || null,
      });
    }
    const unitOptions = Array.from(
      new Set(
        [
          "UN",
          ...movementUnits,
          item.purchaseUm,
          item.consumptionUm,
          ...item.ItemUnit.map((row: { unitCode: string }) => row.unitCode),
          ...globalUnits,
        ]
          .map((unit) =>
            String(unit || "")
              .trim()
              .toUpperCase()
          )
          .filter(Boolean)
      )
    );

    return {
      id: item.id,
      name: item.name,
      classification: item.classification,
      family: item.ComparisonFamily || null,
      brandName: item.Brand?.name || null,
      suppliers: Array.from(new Map<string, { id: string; name: string }>(
        item.StockMovement.filter((movement: any) => movement.Supplier).map(
          (movement: any) => [movement.Supplier.id, movement.Supplier]
        )
      ).values()),
      supplierUnits,
      supplierNames,
      supplierCosts,
      unitOptions,
      defaultUnit: "UN",
    };
  });
}

export async function createMobilePurchaseList(
  name: string,
  items: Array<{ itemId: string; quantity: number; unit: string }>
) {
  const db = itemPrismaEntity.client as any;
  const catalog = await listMobilePurchaseCatalog();
  const available = new Map(catalog.map((item: any) => [item.id, item]));
  if (
    !name.trim() ||
    name.length > 200 ||
    !items.length ||
    items.length > 500 ||
    new Set(items.map((item) => item.itemId)).size !== items.length ||
    items.some((item) => {
      const product = available.get(item.itemId) as any;
      return (
        !product ||
        !Number.isFinite(item.quantity) ||
        item.quantity <= 0 ||
        !product.unitOptions.includes(item.unit)
      );
    })
  )
    throw new Error("Informe nome, produtos, quantidades e unidades válidos.");
  return db.purchaseShoppingList.create({
    data: {
      name,
      Items: {
        createMany: {
          data: items.map((item) => ({
            itemId: item.itemId,
            quantity: item.quantity,
            unit: item.unit,
          })),
        },
      },
    },
  });
}

export async function getMobilePurchaseList(listId: string) {
  const db = itemPrismaEntity.client as any;
  return db.purchaseShoppingList.findUnique({
    where: { id: listId },
    include: {
      Items: {
        orderBy: [{ purchased: "asc" }, { createdAt: "asc" }],
        include: {
          Item: { select: { id: true, name: true, ComparisonFamily: { select: { id: true, name: true, comparisonUnit: true } } } },
          Supplier: { select: { id: true, name: true } },
        },
      },
    },
  });
}

export async function listMobilePurchaseSuppliers() {
  const db = itemPrismaEntity.client as any;
  return db.supplier.findMany({
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  });
}

export async function updateMobilePurchaseListItem(params: {
  listId: string;
  listItemId: string;
  supplierId?: string | null;
  purchased: boolean;
}) {
  const db = itemPrismaEntity.client as any;

  return db.$transaction(async (tx: any) => {
    await tx.purchaseShoppingListItem.updateMany({
      where: {
        id: params.listItemId,
        listId: params.listId,
      },
      data: {
        supplierId: params.supplierId || null,
        purchased: params.purchased,
        purchasedAt: params.purchased ? new Date() : null,
      },
    });

    const remaining = await tx.purchaseShoppingListItem.count({
      where: { listId: params.listId, purchased: false },
    });

    await tx.purchaseShoppingList.update({
      where: { id: params.listId },
      data: {
        status: remaining === 0 ? "completed" : "open",
        completedAt: remaining === 0 ? new Date() : null,
      },
    });
  });
}
