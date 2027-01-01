import { ItemComparisonValidationError, loadComparisonOptions, readItemComparisonData } from "~/domain/item/item-comparison.server";
import type { ComparisonOptions } from "~/domain/item/item-comparison";
import { redirect } from "@remix-run/node";
import type { ActionFunctionArgs, LoaderFunctionArgs } from "@remix-run/node";
import {
  Link,
  Outlet,
  useActionData,
  useLoaderData,
  useLocation,
  useNavigate,
} from "@remix-run/react";
import { useEffect, useState } from "react";
import { ChevronLeft } from "lucide-react";
import { randomUUID } from "node:crypto";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "~/components/ui/alert-dialog";
import { toast } from "~/components/ui/use-toast";
import {
  calculateItemCostAverageWindowMetrics,
  calculateItemCostMetrics,
  getItemAverageCostWindowDays,
} from "~/domain/item/item-cost-metrics.server";
import {
  recalculateItemCostHistory,
  relabelItemCostUnitAfterConsumptionUnitChange,
} from "~/domain/item/item-cost-recalculate.server";
import {
  deletePurchaseConversion,
  inspectPurchaseConversionRemoval,
  inspectPurchaseUnitUsage,
  PurchaseConversionRemovalError,
} from "~/domain/item/item-purchase-conversion-delete.server";
import { recalculatePurchaseConversionMovements } from "~/domain/item/item-purchase-conversion-recalculate.server";
import { buildUniqueItemSellingSlug } from "~/domain/item/item-selling-slug.server";
import { loadItemCostAuditForItem } from "~/domain/item/item-cost-audit.server";
import { getAvailableItemUnits as getAvailableItemUnitsFromServer } from "~/domain/item/item-units.server";
import {
  deleteItemWithLinkedRecords,
  buildItemDeleteBlockedMessage,
  getItemDeleteBlockers,
} from "~/domain/item/item-delete-guard.server";
import { itemVariationPrismaEntity } from "~/domain/item/item-variation.prisma.entity.server";
import { registerItemCostEvent } from "~/domain/costs/item-cost-event.server";
import {
  deleteManualItemCostEntry,
  updateManualItemCostEntry,
} from "~/domain/costs/item-cost-manual-entry.server";
import { supplierPrismaEntity } from "~/domain/supplier/supplier.prisma.entity.server";
import {
  DEFAULT_RECIPE_CHATGPT_PROJECT_URL,
  RECIPE_CHATGPT_PROJECT_URL_SETTING_NAME,
  RECIPE_CHATGPT_SETTINGS_CONTEXT,
} from "~/domain/recipe/recipe-chatgpt-settings";
import {
  buildItemRecipeChatGptImportPreview,
  type ExistingRecipeImportMode,
  importItemRecipeFromChatGpt,
  parseItemRecipeChatGptImportPayload,
} from "~/domain/recipe/item-recipe-chatgpt.server";
import {
  isPizzaFlavorCategory,
  isPizzaFlavorRecipe,
  loadPizzaFlavorCostSheetDefaults,
} from "~/domain/pizza-flavor-wizard/pizza-flavor-cost-sheet.server";
import { ensureItemCostSheetForRecipe } from "~/domain/recipe/recipe-item-cost-sheet.server";
import prismaClient from "~/lib/prisma/client.server";
import { badRequest, ok, serverError } from "~/utils/http-response.server";
import { lastUrlSegment } from "~/utils/url";
import { buildAdminItemsMeta } from "~/domain/item/admin-items-meta";
import { duplicateItemWithLinkedRecords } from "~/domain/item/item-duplicate.server";

export const meta = buildAdminItemsMeta("Detalhes");

export const ITEM_CLASSIFICATIONS = [
  "insumo",
  "semi_acabado",
  "produto_final",
  "embalagem",
  "servico",
  "outro",
] as const;

const ITEM_UNIT_OPTIONS = ["UN", "L", "ML", "KG", "G"];

const itemNavigation = [
  { name: "Principal", href: "main" },
  { name: "Galeria", href: "galeria" },
  { name: "Variações", href: "variations" },
  { name: "Venda", href: "venda" },
  { name: "Custos", href: "costs" },
  { name: "Movimentação estoque", href: "stock-movements" },
  { name: "Receitas", href: "recipes" },
  { name: "Preparação da cozinha", href: "preparacao" },
  { name: "Fichas de Custo", href: "item-cost-sheets" },
  { name: "Compras", href: "purchases" },
  { name: "Etiquetas", href: "labeling" },
];

function toBool(value: FormDataEntryValue | null) {
  return value === "on" || value === "true";
}

function normalizeUnit(value: FormDataEntryValue | string | null | undefined) {
  const normalized = String(value || "")
    .trim()
    .toUpperCase();
  return normalized || null;
}

function parseDateTimeInput(value: FormDataEntryValue | null) {
  const raw = String(value || "").trim();
  if (!raw) return null;
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed;
}

const RECIPE_VARIATION_POLICY_OPTIONS = ["auto", "hide", "show"] as const;

function pickPrimaryItemVariation(item: any) {
  const activeVariations = (item?.ItemVariation || []).filter(
    (row: any) => !row?.deletedAt
  );

  return (
    activeVariations.find((row: any) => row.isReference) ||
    activeVariations[0] ||
    null
  );
}

function countItemCostSheetGroups(sheets: any[]) {
  return new Set(
    (sheets || [])
      .map((sheet: any) =>
        String(sheet?.baseItemCostSheetId || sheet?.id || "")
      )
      .filter(Boolean)
  ).size;
}

function getSupplierNameFromMetadata(metadata: unknown): string | null {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata))
    return null;
  const supplierName = (metadata as Record<string, unknown>).supplierName;
  const normalized = String(supplierName || "").trim();
  return normalized || null;
}

function shouldHideItemHistoryRow(
  row: any,
  movementLookup: Map<
    string,
    { itemId: string | null; deletedAt: Date | null }
  >,
  itemId: string
) {
  const referenceType = String(row?.referenceType || "").trim();
  if (referenceType === "stock-movement-delete") return true;

  const metadata =
    row?.metadata &&
    typeof row.metadata === "object" &&
    !Array.isArray(row.metadata)
      ? (row.metadata as Record<string, unknown>)
      : null;
  if (metadata?.hideFromItemHistory === true) return true;

  const referenceId = String(row?.referenceId || "").trim();
  if (referenceType !== "stock-movement" || !referenceId) return false;

  const movement = movementLookup.get(referenceId);
  if (!movement) return true;
  if (movement.deletedAt) return true;
  return String(movement.itemId || "") !== String(itemId);
}

function findLatestPurchaseSupplierName(history: any[]): string {
  for (const row of history || []) {
    const source = String(row?.source || "")
      .trim()
      .toLowerCase();
    if (source !== "purchase" && source !== "import") continue;
    const supplierName = getSupplierNameFromMetadata(row?.metadata);
    if (supplierName) return supplierName;
  }

  for (const row of history || []) {
    const supplierName = getSupplierNameFromMetadata(row?.metadata);
    if (supplierName) return supplierName;
  }

  return "";
}

function getAvailableItemUnits(itemId?: string) {
  return getAvailableItemUnitsFromServer(itemId);
}

export async function loader({ params }: LoaderFunctionArgs) {
  try {
    const id = params.id;
    if (!id) return badRequest("Item inválido");

    const db = prismaClient as any;
    const ingredientRecipeUsageLookup =
      typeof db.recipeIngredient?.findMany === "function"
        ? db.recipeIngredient.findMany({
            where: { ingredientItemId: id },
            select: {
              id: true,
              recipeId: true,
              Recipe: {
                select: { id: true, name: true, createdAt: true },
              },
            },
            orderBy: [{ updatedAt: "desc" }],
            take: 20,
          })
        : Promise.resolve([]);

    const [
      comparisonOptions,
      loadedItem,
      averageWindowDays,
      unitOptions,
      categories,
      ingredientRecipeUsage,
      suppliers,
      recipeAssistantItems,
      chatGptProjectUrlSetting,
    ] = await Promise.all([
      loadComparisonOptions(),
      db.item.findUnique({
        where: { id },
        include: {
          // Do not include Item.Category here: some environments still run with a Prisma client
          // generated before the item-category relation existed. The UI only needs item.categoryId
          // plus the categories list loaded below.
          MenuItem: {
            select: { id: true, name: true },
            take: 5,
          },
          Recipe: {
            select: { id: true, name: true, createdAt: true },
            take: 5,
          },
          ItemSellingInfo: {
            select: {
              id: true,
              ingredients: true,
              longDescription: true,
              notesPublic: true,
            },
          },
          ItemCostSheet: {
            select: {
              id: true,
              name: true,
              isActive: true,
              updatedAt: true,
              baseItemCostSheetId: true,
              itemVariationId: true,
              ItemVariation: {
                select: {
                  id: true,
                  isReference: true,
                  Variation: { select: { name: true, code: true } },
                },
              },
            },
            orderBy: { updatedAt: "desc" },
            take: 20,
          },
          ItemVariation: {
            where: {
              deletedAt: null,
            },
            include: {
              Variation: true,
              ItemCostVariation: {
                select: {
                  id: true,
                  costAmount: true,
                  unit: true,
                  validFrom: true,
                  createdAt: true,
                  source: true,
                  referenceType: true,
                  referenceId: true,
                  updatedBy: true,
                },
              },
              ItemCostVariationHistory: {
                select: {
                  id: true,
                  costAmount: true,
                  unit: true,
                  validFrom: true,
                  createdAt: true,
                  source: true,
                  referenceType: true,
                  referenceId: true,
                  createdBy: true,
                  metadata: true,
                },
                orderBy: [{ validFrom: "desc" }, { createdAt: "desc" }],
                take: 100,
              },
            },
          },
        },
      }),
      getItemAverageCostWindowDays(),
      getAvailableItemUnits(id),
      db.category.findMany({
        where: { type: "item" },
        select: { id: true, name: true },
        orderBy: [{ name: "asc" }],
      }),
      ingredientRecipeUsageLookup,
      supplierPrismaEntity.findAll(),
      db.item.findMany({
        where: { active: true },
        select: {
          id: true,
          name: true,
          classification: true,
          consumptionUm: true,
        },
        orderBy: [{ name: "asc" }],
        take: 500,
      }),
      db.setting.findFirst({
        where: {
          context: RECIPE_CHATGPT_SETTINGS_CONTEXT,
          name: RECIPE_CHATGPT_PROJECT_URL_SETTING_NAME,
        },
        orderBy: [{ createdAt: "desc" }],
        select: { value: true },
      }),
    ]);

    if (!loadedItem) return badRequest("Item não encontrado");
    const item = await db.item.findUnique({
      where: { id },
      include: {
        MenuItem: { select: { id: true, name: true }, take: 5 },
        Recipe: {
          select: {
            id: true,
            name: true,
            createdAt: true,
            RecipeIngredient: {
              select: {
                IngredientItem: { select: { id: true, name: true } },
              },
              orderBy: [{ sortOrderIndex: "asc" }, { createdAt: "asc" }],
            },
          },
          take: 5,
        },
        ItemSellingInfo: {
          select: {
            id: true,
            ingredients: true,
            longDescription: true,
            notesPublic: true,
          },
        },
        ItemCostSheet: {
          select: {
            id: true,
            name: true,
            isActive: true,
            updatedAt: true,
            baseItemCostSheetId: true,
            itemVariationId: true,
            ItemVariation: {
              select: {
                id: true,
                isReference: true,
                Variation: { select: { name: true, code: true } },
              },
            },
          },
          orderBy: { updatedAt: "desc" },
          take: 20,
        },
        ItemVariation: {
          where: { deletedAt: null },
          include: {
            Variation: true,
            ItemCostVariation: {
              select: {
                id: true,
                costAmount: true,
                unit: true,
                validFrom: true,
                createdAt: true,
                source: true,
                referenceType: true,
                referenceId: true,
                updatedBy: true,
              },
            },
            ItemCostVariationHistory: {
              select: {
                id: true,
                costAmount: true,
                unit: true,
                validFrom: true,
                createdAt: true,
                source: true,
                referenceType: true,
                referenceId: true,
                createdBy: true,
                metadata: true,
              },
              orderBy: [{ validFrom: "desc" }, { createdAt: "desc" }],
              take: 100,
            },
          },
          orderBy: [{ createdAt: "asc" }],
        },
        ItemPurchaseConversion: {
          select: { id: true, purchaseUm: true, factor: true },
          orderBy: { purchaseUm: "asc" },
        },
        ItemUnit: {
          select: { id: true, unitCode: true },
        },
      },
    });

    if (!item) return badRequest("Item não encontrado");

    const linkedRecipeIds = (item.Recipe || []).map((recipe: any) => recipe.id);
    const sameItemRecipeSheetRows =
      linkedRecipeIds.length > 0
        ? await db.itemCostSheet.findMany({
            where: {
              itemId: id,
              OR: [
                {
                  ItemCostSheetComponent: {
                    some: { type: "recipe", refId: { in: linkedRecipeIds } },
                  },
                },
                {
                  ItemCostSheetLine: {
                    some: { type: "recipe", refId: { in: linkedRecipeIds } },
                  },
                },
              ],
            },
            select: {
              id: true,
              name: true,
              baseItemCostSheetId: true,
              status: true,
              isActive: true,
              ItemCostSheetComponent: {
                where: { type: "recipe", refId: { in: linkedRecipeIds } },
                select: { refId: true },
              },
              ItemCostSheetLine: {
                where: { type: "recipe", refId: { in: linkedRecipeIds } },
                select: { refId: true },
              },
            },
          })
        : [];
    const sameItemCostSheetsByRecipeId = new Map<string, Map<string, any>>();

    for (const sheet of sameItemRecipeSheetRows) {
      const rootSheetId = String(sheet.baseItemCostSheetId || sheet.id);
      const referencedRecipeIds = new Set(
        [
          ...(sheet.ItemCostSheetComponent || []),
          ...(sheet.ItemCostSheetLine || []),
        ]
          .map((row: any) => String(row.refId || "").trim())
          .filter(Boolean)
      );

      for (const recipeId of referencedRecipeIds) {
        const sheetsByRootId =
          sameItemCostSheetsByRecipeId.get(recipeId) || new Map<string, any>();
        const current = sheetsByRootId.get(rootSheetId);
        sheetsByRootId.set(rootSheetId, {
          id: rootSheetId,
          name: sheet.name,
          status: sheet.status,
          isActive: Boolean(current?.isActive || sheet.isActive),
        });
        sameItemCostSheetsByRecipeId.set(recipeId, sheetsByRootId);
      }
    }

    // Load all units plus the restricted subset used by purchases UI
    const measurementUnits =
      typeof db.measurementUnit?.findMany === "function"
        ? await db.measurementUnit.findMany({
            where: { active: true },
            select: {
              id: true,
              code: true,
              name: true,
              kind: true,
              scope: true,
            },
            orderBy: [{ code: "asc" }],
          })
        : [];
    const restrictedUnits = measurementUnits.filter(
      (unit: any) => unit.scope === "restricted"
    );
    const linkedUnitCodes = new Set<string>(
      (item.ItemUnit ?? []).map((u: any) => u.unitCode)
    );

    const primaryVariation = pickPrimaryItemVariation(item);
    const rawPrimaryHistory = primaryVariation?.ItemCostVariationHistory || [];
    const stockMovementReferenceIds = Array.from(
      new Set(
        rawPrimaryHistory
          .filter(
            (row: any) =>
              String(row?.referenceType || "").trim() === "stock-movement" &&
              row?.referenceId
          )
          .map((row: any) => String(row.referenceId))
      )
    );
    const referencedMovements =
      stockMovementReferenceIds.length > 0
        ? await db.stockMovement.findMany({
            where: { id: { in: stockMovementReferenceIds } },
            select: { id: true, itemId: true, deletedAt: true },
          })
        : [];
    const movementLookup = new Map<
      string,
      { itemId: string | null; deletedAt: Date | null }
    >(
      referencedMovements.map((movement: any) => [
        String(movement.id),
        {
          itemId: movement.itemId || null,
          deletedAt: movement.deletedAt || null,
        },
      ])
    );
    const primaryHistory = rawPrimaryHistory.filter(
      (row: any) => !shouldHideItemHistoryRow(row, movementLookup, item.id)
    );
    const currentCost = primaryVariation?.ItemCostVariation || null;
    const historyForMetrics =
      primaryHistory.length > 0
        ? primaryHistory
        : currentCost
        ? [currentCost]
        : [];
    const costMetrics = calculateItemCostMetrics({
      item,
      history: historyForMetrics,
      averageWindowDays,
    });
    const costAverageWindows = [30, 60, 90].map((windowDays) =>
      calculateItemCostAverageWindowMetrics({
        item,
        history: historyForMetrics,
        averageWindowDays: windowDays,
      })
    );
    const latestPurchaseSupplierName =
      findLatestPurchaseSupplierName(primaryHistory);
    const costAuditHistory = primaryVariation?.id
      ? await loadItemCostAuditForItem(primaryVariation.id, 30)
      : [];
    const [linkedRecipeCount, itemCostSheetCountRows] = await Promise.all([
      typeof db.recipe?.count === "function"
        ? db.recipe.count({ where: { itemId: id } })
        : Promise.resolve(item.Recipe?.length || 0),
      typeof db.itemCostSheet?.findMany === "function"
        ? db.itemCostSheet.findMany({
            where: { itemId: id },
            select: { id: true, baseItemCostSheetId: true },
          })
        : Promise.resolve(item.ItemCostSheet || []),
    ]);

    return ok({
      item: {
        ...item,
        Recipe: (item.Recipe || []).map((recipe: any) => ({
          ...recipe,
          _sameItemCostSheets: Array.from(
            sameItemCostSheetsByRecipeId.get(recipe.id)?.values() || []
          ),
        })),
        _baseItemVariation: primaryVariation,
        _itemCostVariationHistory: primaryHistory,
        _itemCostVariationCurrent: currentCost,
        _ingredientRecipeUsage: ingredientRecipeUsage,
        _latestPurchaseSupplierName: latestPurchaseSupplierName,
        _costAuditHistory: costAuditHistory,
        _linkedRecipeCount: linkedRecipeCount,
        _itemCostSheetCount: countItemCostSheetGroups(itemCostSheetCountRows),
      },
      comparisonOptions,
      costMetrics,
      costAverageWindows,
      averageWindowDays,
      unitOptions,
      categories,
      suppliers,
      measurementUnits,
      restrictedUnits,
      linkedUnitCodes: Array.from(linkedUnitCodes),
      recipeAssistantItems,
      recipeAssistantChatGptProjectUrl:
        String(chatGptProjectUrlSetting?.value || "").trim() ||
        DEFAULT_RECIPE_CHATGPT_PROJECT_URL,
    });
  } catch (error) {
    return serverError(error);
  }
}

export async function action({ request, params }: ActionFunctionArgs) {
  try {
    const id = params.id;
    if (!id) return badRequest("Item inválido");

    const formData = await request.formData();
    const _action = String(formData.get("_action") || "");
    const db = prismaClient as any;

    if (_action === "item-update") {
      const name = String(formData.get("name") || "").trim();
      const description = String(formData.get("description") || "").trim();
      const classification = String(
        formData.get("classification") || ""
      ).trim();
      const consumptionUm = normalizeUnit(formData.get("consumptionUm"));
      const categoryIdRaw = String(formData.get("categoryId") || "").trim();
      const categoryId = categoryIdRaw || null;
      const recipeVariationPolicyRaw = String(
        formData.get("recipeVariationPolicy") || "auto"
      )
        .trim()
        .toLowerCase();
      const recipeVariationPolicy = RECIPE_VARIATION_POLICY_OPTIONS.includes(
        recipeVariationPolicyRaw as any
      )
        ? recipeVariationPolicyRaw
        : "auto";

      if (!name) return badRequest("Informe o nome do item");
      if (!classification) return badRequest("Informe a classificação");

      const availableUnits = await getAvailableItemUnits(id);

      if (consumptionUm && !availableUnits.includes(consumptionUm)) {
        return badRequest("Unidade de consumo inválida");
      }

      if (categoryId) {
        const categoryExists = await db.category.findUnique({
          where: { id: categoryId },
          select: { id: true, type: true },
        });

        if (!categoryExists || categoryExists.type !== "item") {
          return badRequest("Categoria inválida");
        }
      }

      const currentItem = await db.item.findUnique({
        where: { id },
        select: {
          consumptionUm: true,
          archivedAt: true,
          ItemSellingInfo: {
            select: {
              slug: true,
            },
          },
        },
      });
      const previousConsumptionUm = normalizeUnit(currentItem?.consumptionUm);
      const canSell = currentItem?.archivedAt
        ? false
        : toBool(formData.get("canSell"));

      const comparisonData = await readItemComparisonData(formData, db);
      await db.item.update({
        where: { id },
        data: {
          ...comparisonData,
          name,
          description: description || null,
          classification,
          Category: categoryId ? { connect: { id: categoryId } } : { disconnect: true },
          recipeVariationPolicy,
          consumptionUm,
          active: currentItem?.archivedAt
            ? false
            : toBool(formData.get("active")),
          canPurchase: toBool(formData.get("canPurchase")),
          canTransform: toBool(formData.get("canTransform")),
          canSell,
          canStock: toBool(formData.get("canStock")),
        },
      });

      if (canSell && !currentItem?.ItemSellingInfo?.slug) {
        const sellingSlug = await buildUniqueItemSellingSlug(db, name, {
          itemId: id,
        });

        await db.itemSellingInfo.upsert({
          where: { itemId: id },
          update: { slug: sellingSlug },
          create: { itemId: id, slug: sellingSlug },
        });
      }

      const costUnitRelabel =
        previousConsumptionUm && consumptionUm !== previousConsumptionUm
          ? await relabelItemCostUnitAfterConsumptionUnitChange({
              itemId: id,
              fromUnit: previousConsumptionUm,
              toUnit: consumptionUm,
            })
          : null;

      const hasConfiguredVariations = !!(await db.itemVariation.findFirst({
        where: {
          itemId: id,
          deletedAt: null,
          Variation: {
            is: {
              deletedAt: null,
            },
          },
        },
        select: { id: true },
      }));

      const relabeledCount =
        Number(costUnitRelabel?.currentUpdated || 0) +
        Number(costUnitRelabel?.historyUpdated || 0);

      return ok({
        message:
          relabeledCount > 0
            ? `Item atualizado com sucesso. ${relabeledCount} registro(s) de custo foram ajustados de ${costUnitRelabel?.fromUnit} para ${costUnitRelabel?.toUnit}.`
            : "Item atualizado com sucesso",
        missingVariations: !hasConfiguredVariations,
        costUnitRelabel,
      });
    }

    if (_action === "item-archive" || _action === "item-restore") {
      const restoring = _action === "item-restore";
      const result = await db.item.updateMany({
        where: restoring
          ? { id, archivedAt: { not: null } }
          : { id, archivedAt: null },
        data: restoring
          ? { archivedAt: null }
          : { archivedAt: new Date(), active: false, canSell: false },
      });

      if (result.count === 0) {
        return badRequest("Item não encontrado ou estado já alterado");
      }

      return ok({
        action: _action,
        message: restoring
          ? "Item restaurado. Ele permanece inativo e com a venda desativada até você reativá-lo."
          : "Item arquivado e retirado das operações e canais de venda.",
      });
    }

    if (_action === "item-delete") {
      const deleteLinkedRecipe = formData.get("deleteLinkedRecipe") === "on";
      const deleteLinkedCostSheets =
        formData.get("deleteLinkedCostSheets") === "on";
      const deleteOptions = {
        deleteLinkedRecipe,
        deleteLinkedCostSheets,
      };
      const blockers = await getItemDeleteBlockers(db, id, deleteOptions);

      if (blockers.length > 0) {
        return badRequest(buildItemDeleteBlockedMessage(blockers));
      }

      await deleteItemWithLinkedRecords(db, id, deleteOptions);

      return redirect("/admin/items");
    }

    if (_action === "item-duplicate") {
      try {
        const duplicatedItem = await duplicateItemWithLinkedRecords(db, id, {
          name: String(formData.get("duplicateName") || "").trim(),
          duplicateRecipe: toBool(formData.get("duplicateRecipe")),
          duplicateCostSheet: toBool(formData.get("duplicateCostSheet")),
        });

        const duplicationResultParams = new URLSearchParams({
          duplicatedItemId: duplicatedItem.id,
          duplicatedItemName: duplicatedItem.name,
        });

        return redirect(
          `/admin/items/${id}/main?${duplicationResultParams.toString()}`
        );
      } catch (error) {
        return badRequest(
          (error as Error)?.message || "Não foi possível duplicar o item"
        );
      }
    }

    if (_action === "item-recipe-chatgpt-preview") {
      const chatGptResponse = String(
        formData.get("chatGptResponse") || ""
      ).trim();
      const existingRecipeImportMode = String(
        formData.get("existingRecipeImportMode") || "replace_existing"
      ).trim() as ExistingRecipeImportMode;
      if (!chatGptResponse)
        return badRequest("Cole a resposta do ChatGPT antes de pré-visualizar");

      const item = await db.item.findUnique({
        where: { id },
        include: {
          Recipe: {
            select: { id: true, name: true },
            take: 10,
          },
          ItemCostSheet: {
            select: { id: true, baseItemCostSheetId: true },
            take: 20,
          },
          ItemVariation: {
            where: { deletedAt: null },
            include: { Variation: true },
            orderBy: [{ createdAt: "asc" }],
          },
        },
      });
      if (!item) return badRequest("Item não encontrado");

      try {
        const payload = parseItemRecipeChatGptImportPayload(chatGptResponse);
        const { preview } = await buildItemRecipeChatGptImportPreview({
          db,
          item,
          payload,
          existingRecipeImportMode,
        });

        return ok({
          message: "Pré-visualização gerada",
          payload: preview,
        });
      } catch (error) {
        return badRequest(
          (error as Error)?.message ||
            "Erro ao gerar pré-visualização da importação"
        );
      }
    }

    if (_action === "item-recipe-chatgpt-import") {
      const chatGptResponse = String(
        formData.get("chatGptResponse") || ""
      ).trim();
      const existingRecipeImportMode = String(
        formData.get("existingRecipeImportMode") || "replace_existing"
      ).trim() as ExistingRecipeImportMode;
      if (!chatGptResponse)
        return badRequest("Cole a resposta do ChatGPT antes de importar");

      const item = await db.item.findUnique({
        where: { id },
        include: {
          Recipe: {
            select: { id: true, name: true },
            take: 10,
          },
          ItemCostSheet: {
            select: { id: true, baseItemCostSheetId: true },
            take: 20,
          },
          ItemVariation: {
            where: { deletedAt: null },
            include: { Variation: true },
            orderBy: [{ createdAt: "asc" }],
          },
        },
      });
      if (!item) return badRequest("Item não encontrado");

      try {
        const payload = parseItemRecipeChatGptImportPayload(chatGptResponse);
        if (payload.ingredients.length === 0) {
          return badRequest(
            "A resposta só contém ingredientes faltantes. Cadastre os itens e tente novamente."
          );
        }

        const result = await importItemRecipeFromChatGpt({
          db,
          item,
          payload,
          existingRecipeImportMode,
        });

        return ok({
          message: "Receita e ficha técnica geradas com sucesso",
          payload: result,
        });
      } catch (error) {
        return badRequest(
          (error as Error)?.message || "Erro ao importar receita do ChatGPT"
        );
      }
    }

    if (_action === "item-purchase-conversion-add") {
      const currentItem = await db.item.findUnique({
        where: { id },
        select: { id: true, consumptionUm: true },
      });

      if (!currentItem) return badRequest("Item não encontrado");
      if (!currentItem.consumptionUm) {
        return badRequest(
          "Defina primeiro a unidade de consumo na aba Principal"
        );
      }

      const purchaseUm = normalizeUnit(formData.get("purchaseUm"));
      const factorRaw = String(formData.get("factor") || "").trim();
      const factor = factorRaw ? Number(factorRaw) : null;

      if (!purchaseUm) return badRequest("Informe a unidade de compra");
      if (!(Number.isFinite(factor) && factor > 0))
        return badRequest("Informe um fator maior que zero");

      const measurementUnit = await db.measurementUnit.findUnique({
        where: { code: purchaseUm },
        select: { code: true, scope: true, active: true },
      });
      if (!measurementUnit?.active)
        return badRequest("Unidade de compra inválida ou inativa");

      const recalculated = await db.$transaction(async (tx: any) => {
        if (measurementUnit.scope === "restricted") {
          await tx.itemUnit.upsert({
            where: { itemId_unitCode: { itemId: id, unitCode: purchaseUm } },
            create: { id: randomUUID(), itemId: id, unitCode: purchaseUm },
            update: {},
          });
        }

        await tx.itemPurchaseConversion.upsert({
          where: { itemId_purchaseUm: { itemId: id, purchaseUm } },
          create: { id: randomUUID(), itemId: id, purchaseUm, factor },
          update: { factor },
        });
        if (formData.get("recalculate") !== "true") return null;
        return recalculatePurchaseConversionMovements(tx, {
          itemId: id,
          purchaseUm,
          consumptionUm: currentItem.consumptionUm,
          factor,
        });
      }, { timeout: 30000 });

      return ok(recalculated === null
        ? "Conversão salva com sucesso"
        : `Conversão salva. ${recalculated} movimento(s) recalculado(s).`);
    }

    if (_action === "item-purchase-conversion-delete-preview" || _action === "item-purchase-conversion-delete") {
      const conversionId = String(formData.get("conversionId") || "").trim();
      if (!conversionId) return badRequest("Conversão inválida");
      try {
        if (_action === "item-purchase-conversion-delete-preview") {
          const { usage } = await inspectPurchaseConversionRemoval(db, id, conversionId);
          return ok({ payload: { ...usage, conversionId } });
        }
        const result = await db.$transaction((tx: any) => deletePurchaseConversion(tx, {
          itemId: id,
          conversionId,
          replacementUm: normalizeUnit(formData.get("replacementUm")),
        }), { timeout: 30000, isolationLevel: "Serializable" });
        return ok({
          message: `Conversão removida. ${result.recalculated} movimento(s) substituído(s) e recalculado(s).`,
          payload: { removedConversionId: conversionId },
        });
      } catch (error) {
        if (error instanceof PurchaseConversionRemovalError) return badRequest(error.message);
        throw error;
      }
    }

    if (_action === "item-cost-add") {
      const costAmount = Number(formData.get("costAmount") || 0);
      const unit = String(formData.get("unit") || "").trim();
      const source = String(formData.get("source") || "manual").trim();
      const supplierName = String(formData.get("supplierName") || "").trim();
      const notes = String(formData.get("notes") || "").trim();
      const comparisonOnly = formData.get("comparisonOnly") === "on";

      if (!(costAmount > 0))
        return badRequest("Informe um custo maior que zero");

      const baseItemVariation =
        await itemVariationPrismaEntity.findPrimaryVariationForItem(id, {
          ensureBaseIfMissing: true,
        });
      if (!baseItemVariation?.id)
        return badRequest("Nenhuma variação disponível para registrar custo");
      const metadata = {
        supplierName: supplierName || null,
        notes: notes || null,
        comparisonOnly,
        excludeFromMetrics: comparisonOnly,
        legacyAction: "item-cost-add",
      };

      if (comparisonOnly) {
        await registerItemCostEvent({
          itemVariationId: baseItemVariation.id,
          costAmount,
          unit: unit || null,
          source: source || "manual",
          movementType: source as any,
          originType: "item-cost-manual-entry",
          originRefId: id,
          appliedBy: null,
          validFrom: new Date(),
          metadata,
          comparisonOnly: true,
        });
      } else {
        await registerItemCostEvent({
          itemVariationId: baseItemVariation.id,
          costAmount,
          unit: unit || null,
          source: source || "manual",
          movementType: source as any,
          originType: "item-cost-manual-entry",
          originRefId: id,
          appliedBy: null,
          validFrom: new Date(),
          metadata,
        });
      }

      return ok("Custo registrado com sucesso");
    }

    if (_action === "item-cost-manual-update") {
      const historyId = String(formData.get("historyId") || "").trim();
      const costAmount = Number(formData.get("costAmount") || 0);
      const unit = String(formData.get("unit") || "").trim();
      const source = String(formData.get("source") || "manual").trim();
      const supplierName = String(formData.get("supplierName") || "").trim();
      const notes = String(formData.get("notes") || "").trim();
      const validFrom = parseDateTimeInput(formData.get("validFrom"));

      if (!historyId) return badRequest("Levantamento manual inválido");
      if (!(costAmount > 0))
        return badRequest("Informe um custo maior que zero");
      if (!validFrom) return badRequest("Informe uma data válida");

      await updateManualItemCostEntry({
        itemId: id,
        historyId,
        costAmount,
        unit,
        source,
        supplierName,
        notes,
        validFrom,
      });

      return ok({
        action: "item-cost-manual-update",
        historyId,
        message: "Levantamento manual atualizado com sucesso",
      });
    }

    if (_action === "item-cost-manual-delete") {
      const historyId = String(formData.get("historyId") || "").trim();
      if (!historyId) return badRequest("Levantamento manual inválido");

      await deleteManualItemCostEntry({
        itemId: id,
        historyId,
      });

      return ok({
        action: "item-cost-manual-delete",
        historyId,
        message: "Levantamento manual eliminado com sucesso",
      });
    }

    if (_action === "supplier-quick-create") {
      const name = String(formData.get("name") || "").trim();

      if (!name) return badRequest("Informe o nome do fornecedor");

      const created = await supplierPrismaEntity.create({
        name,
      });

      return ok({
        message: "Fornecedor criado com sucesso",
        supplier: {
          id: created.id,
          name: created.name,
          cnpj: created.cnpj,
        },
      });
    }

    if (_action === "item-variations-update") {
      const variationIds = Array.from(
        new Set(
          formData
            .getAll("variationIds")
            .map((value) => String(value || "").trim())
            .filter(Boolean)
        )
      );
      const referenceVariationId = String(
        formData.get("referenceVariationId") || ""
      ).trim();
      const confirmedRecipeVariationRemoval =
        String(formData.get("confirmRecipeVariationRemoval") || "") === "true";

      const allowedVariations = await db.variation.findMany({
        where: {
          id: { in: variationIds },
          deletedAt: null,
        },
        select: { id: true },
      });

      const normalizedVariationIds = allowedVariations.map(
        (row: any) => row.id
      );
      const recipeLinkedVariationsToDisable = await db.itemVariation.findMany({
        where: {
          itemId: id,
          deletedAt: null,
          recipeId: { not: null },
          variationId: { notIn: normalizedVariationIds },
        },
        select: {
          id: true,
          Variation: { select: { name: true } },
          Recipe: { select: { name: true } },
        },
      });

      if (
        recipeLinkedVariationsToDisable.length > 0 &&
        !confirmedRecipeVariationRemoval
      ) {
        const labels = recipeLinkedVariationsToDisable
          .map((row: any) => {
            const variationName = row.Variation?.name || "Variação sem nome";
            const recipeName = row.Recipe?.name || "receita vinculada";
            return `${variationName} (${recipeName})`;
          })
          .join(", ");

        return badRequest(
          `Confirme a eliminação da variação com receita vinculada antes de salvar: ${labels}`
        );
      }

      const linked = await itemVariationPrismaEntity.replaceItemVariations(
        id,
        normalizedVariationIds
      );

      const activeRows = (linked || []).filter((row: any) => !row.deletedAt);
      const requestedReference = activeRows.find(
        (row: any) => row.variationId === referenceVariationId
      );
      const fallbackReference =
        activeRows.find((row: any) => row.isReference) || activeRows[0];

      const nextReference = requestedReference || fallbackReference;

      if (nextReference?.id) {
        await itemVariationPrismaEntity.setReferenceVariation({
          itemId: id,
          itemVariationId: nextReference.id,
        });
      }

      return ok("Variantes do item atualizadas com sucesso");
    }

    if (_action === "item-unit-link") {
      const unitCode = String(formData.get("unitCode") || "")
        .trim()
        .toUpperCase();
      if (!unitCode) return badRequest("Informe a unidade");
      const unit = await db.measurementUnit.findUnique({
        where: { code: unitCode },
      });
      if (!unit || unit.scope !== "restricted")
        return badRequest("Unidade inválida ou não restrita");
      await db.itemUnit.upsert({
        where: { itemId_unitCode: { itemId: id, unitCode } },
        create: { id: randomUUID(), itemId: id, unitCode },
        update: {},
      });
      return ok("Unidade vinculada");
    }

    if (_action === "item-unit-unlink") {
      const itemUnitId = String(formData.get("itemUnitId") || "").trim();
      if (!itemUnitId) return badRequest("Vínculo inválido");
      const existing = await db.itemUnit.findUnique({
        where: { id: itemUnitId },
      });
      if (!existing || existing.itemId !== id)
        return badRequest("Vínculo não encontrado");
      try {
        await db.$transaction(async (tx: any) => {
          const { usage } = await inspectPurchaseUnitUsage(tx, id, existing.unitCode);
          const conversion = await tx.itemPurchaseConversion.findUnique({
            where: { itemId_purchaseUm: { itemId: id, purchaseUm: existing.unitCode } },
          });
          if (usage.requiresReplacement || conversion) {
            throw new PurchaseConversionRemovalError(
              "Unidade em uso. Remova a conversão pela aba Compras, escolhendo uma unidade substituta, ou revise os vínculos antes de desvincular."
            );
          }
          await tx.itemUnit.delete({ where: { id: itemUnitId } });
        }, { isolationLevel: "Serializable" });
      } catch (error) {
        if (error instanceof PurchaseConversionRemovalError) return badRequest(error.message);
        throw error;
      }
      return ok("Unidade desvinculada");
    }

    if (_action === "item-cost-recalculate") {
      const result = await recalculateItemCostHistory(id);
      return ok({
        message: `Recalculado: ${result.updated} atualizados, ${result.skipped} sem alteração, ${result.errors} erros`,
        ...result,
      });
    }

    if (_action === "item-recipe-create") {
      const currentItem = await db.item.findUnique({
        where: { id },
        select: { id: true, name: true },
      });
      if (!currentItem) return badRequest("Item não encontrado");

      const newRecipe = await db.recipe.create({
        data: {
          id: randomUUID(),
          name: currentItem.name,
          itemId: id,
        },
      });

      return redirect(`/admin/recipes/${newRecipe.id}`);
    }

    if (_action === "item-recipe-cost-sheet-create") {
      const recipeId = String(formData.get("recipeId") || "").trim();
      if (!recipeId) return badRequest("Receita inválida");

      const [currentItem, recipe, existingComponent, existingLegacyLine] =
        await Promise.all([
          db.item.findUnique({
            where: { id },
            select: { id: true, name: true, categoryId: true },
          }),
          db.recipe.findFirst({
            where: { id: recipeId, itemId: id },
            select: { id: true, name: true, type: true },
          }),
          db.itemCostSheetComponent.findFirst({
            where: {
              type: "recipe",
              refId: recipeId,
              ItemCostSheet: { is: { itemId: id } },
            },
            select: { id: true },
          }),
          db.itemCostSheetLine.findFirst({
            where: {
              type: "recipe",
              refId: recipeId,
              ItemCostSheet: { is: { itemId: id } },
            },
            select: { id: true },
          }),
        ]);

      if (!currentItem) return badRequest("Item não encontrado");
      if (!recipe) return badRequest("Receita não vinculada a este item");
      if (existingComponent || existingLegacyLine) {
        return badRequest(
          "Esta receita já está incluída em uma ficha técnica do item"
        );
      }

      const itemCategory = currentItem.categoryId
        ? await db.category.findUnique({
            where: { id: currentItem.categoryId },
            select: { name: true },
          })
        : null;
      const isPizzaFlavor =
        isPizzaFlavorRecipe(recipe) ||
        isPizzaFlavorCategory(itemCategory || {});
      const supplementalComponents = isPizzaFlavor
        ? await loadPizzaFlavorCostSheetDefaults(db)
        : [];
      const { rootSheetId } = await ensureItemCostSheetForRecipe({
        db,
        item: currentItem,
        recipe,
        supplementalComponents,
        componentNotes: "Receita adicionada pela aba de receitas do item",
      });

      return ok({
        message: isPizzaFlavor
          ? "Ficha técnica criada em rascunho com a receita, a massa base e a embalagem"
          : "Ficha técnica criada em rascunho com a receita",
        itemCostSheetId: rootSheetId,
      });
    }

    return badRequest("Ação inválida");
  } catch (error) {
    if (error instanceof ItemComparisonValidationError) return badRequest(error.message);
    return serverError(error);
  }
}

export type AdminItemOutletContext = {
  comparisonOptions: ComparisonOptions;
  item: any;
  classifications: readonly string[];
  unitOptions: string[];
  categories: Array<{ id: string; name: string }>;
  suppliers: Array<{ id: string; name: string; cnpj?: string | null }>;
  recipeAssistantItems: Array<{
    id: string;
    name: string;
    classification?: string | null;
    consumptionUm?: string | null;
  }>;
  recipeAssistantChatGptProjectUrl: string;
  costMetrics: any;
  costAverageWindows: Array<{
    averageWindowDays: number;
    averageCostPerConsumptionUnit: number | null;
    averageSamplesCount: number;
  }>;
  averageWindowDays: number;
  measurementUnits: Array<{
    id: string;
    code: string;
    name: string;
    kind: string | null;
    scope: string | null;
  }>;
  restrictedUnits: Array<{
    id: string;
    code: string;
    name: string;
    kind: string | null;
  }>;
  linkedUnitCodes: string[];
};

export default function AdminItemDetailLayout() {
  const loaderData = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();
  const location = useLocation();
  const navigate = useNavigate();
  const [showMissingVariationsDialog, setShowMissingVariationsDialog] =
    useState(false);

  const item = (loaderData?.payload as any)?.item;
  const costMetrics = (loaderData?.payload as any)?.costMetrics;
  const costAverageWindows = ((loaderData?.payload as any)
    ?.costAverageWindows || []) as Array<{
    averageWindowDays: number;
    averageCostPerConsumptionUnit: number | null;
    averageSamplesCount: number;
  }>;
  const averageWindowDays = Number(
    (loaderData?.payload as any)?.averageWindowDays || 30
  );
  const unitOptions = ((loaderData?.payload as any)?.unitOptions ||
    ITEM_UNIT_OPTIONS) as string[];
  const categories = ((loaderData?.payload as any)?.categories || []) as Array<{
    id: string;
    name: string;
  }>;
  const suppliers = ((loaderData?.payload as any)?.suppliers || []) as Array<{
    id: string;
    name: string;
    cnpj?: string | null;
  }>;
  const activeTab = getItemActiveTab(location.pathname);

  useEffect(() => {
    if (actionData?.status === 200) {
      toast({ title: "Ok", description: actionData.message });
    }

    if (actionData?.status && actionData.status >= 400) {
      toast({
        title: "Erro",
        description: actionData.message,
        variant: "destructive",
      });
    }

    const shouldPromptMissingVariations =
      actionData?.status === 200 &&
      actionData?.payload?.missingVariations === true;

    if (shouldPromptMissingVariations) {
      setShowMissingVariationsDialog(true);
    }
  }, [actionData]);

  if (!item) {
    const message = loaderData?.message || "Nao foi possivel carregar o item.";
    return <div className="p-4 text-sm text-muted-foreground">{message}</div>;
  }

  return (
    <div className="flex flex-col gap-6">
      <section className="space-y-5 border-b border-slate-200/80 pb-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-2xl font-semibold tracking-tight text-slate-950">
                {item.name}
              </h2>
              {item.archivedAt ? (
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">
                  Arquivado
                </span>
              ) : null}
            </div>
            <p className="text-sm text-slate-500">{item.id}</p>
            {item.archivedAt ? (
              <p className="text-sm text-amber-700">
                Este item está fora das operações e dos canais de venda.
              </p>
            ) : null}
          </div>
        </div>
      </section>

      <div className="space-y-6">
        <nav className="overflow-x-auto border-b border-slate-100">
          <div className="flex min-w-max items-center gap-6 text-sm">
            {itemNavigation.map((navItem) => {
              const isActive = activeTab === navItem.href;
              const navCount =
                navItem.href === "recipes"
                  ? Number(item._linkedRecipeCount || 0)
                  : navItem.href === "item-cost-sheets"
                  ? Number(item._itemCostSheetCount || 0)
                  : null;
              return (
                <Link
                  key={navItem.href}
                  to={navItem.href}
                  className={`inline-flex items-center gap-1.5 border-b-2 pb-3 font-medium transition ${
                    isActive
                      ? "border-slate-950 text-slate-950"
                      : "border-transparent text-slate-400 hover:text-slate-700"
                  }`}
                >
                  <span>{navItem.name}</span>
                  {navCount !== null ? (
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold leading-none ${
                        isActive
                          ? "bg-slate-950 text-white"
                          : "bg-slate-100 text-slate-500"
                      }`}
                    >
                      {navCount}
                    </span>
                  ) : null}
                </Link>
              );
            })}
          </div>
        </nav>

        <Outlet
          context={{
            comparisonOptions: (loaderData?.payload as any)?.comparisonOptions,
            item,
            classifications: ITEM_CLASSIFICATIONS,
            unitOptions,
            categories,
            suppliers,
            recipeAssistantItems:
              (loaderData?.payload as any)?.recipeAssistantItems || [],
            recipeAssistantChatGptProjectUrl: String(
              (loaderData?.payload as any)?.recipeAssistantChatGptProjectUrl ||
                ""
            ),
            costMetrics,
            costAverageWindows,
            averageWindowDays,
            measurementUnits:
              (loaderData?.payload as any)?.measurementUnits || [],
            restrictedUnits:
              (loaderData?.payload as any)?.restrictedUnits || [],
            linkedUnitCodes:
              (loaderData?.payload as any)?.linkedUnitCodes || [],
          }}
        />
      </div>

      <AlertDialog
        open={showMissingVariationsDialog}
        onOpenChange={setShowMissingVariationsDialog}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Este item ainda não tem variações configuradas
            </AlertDialogTitle>
            <AlertDialogDescription>
              Você quer configurar as variações agora? Se continuar, o sistema
              vai abrir a aba de variações deste item.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Depois</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => navigate(`/admin/items/${item.id}/variations`)}
            >
              Configurar agora
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function getItemActiveTab(pathname: string) {
  const segments = pathname.split("/").filter(Boolean);
  const itemIdIndex = segments.findIndex((segment) => segment === "items");

  if (itemIdIndex < 0) return lastUrlSegment(pathname);

  return segments[itemIdIndex + 2] || lastUrlSegment(pathname);
}
