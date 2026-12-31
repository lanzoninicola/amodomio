import type {
  ActionFunctionArgs,
  LoaderFunctionArgs,
  MetaFunction,
} from "@remix-run/node";
import { defer } from "@remix-run/node";
import {
  Await,
  Form,
  Link,
  useLoaderData,
  useNavigation,
  useSearchParams,
} from "@remix-run/react";
import { ChevronLeft, PlusCircle } from "lucide-react";
import { Suspense } from "react";
import {
  ItemFilterSelect,
  type ItemFilterOption,
} from "~/components/admin/item-filter-select";
import {
  StockMovementTableHeader,
  StockMovementTableRow,
} from "~/components/admin/stock-movement-table-row";
import { Separator } from "~/components/ui/separator";
import Container from "~/components/layout/container/container";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { Table, TableBody, TableCell, TableRow } from "~/components/ui/table";
import { authenticator } from "~/domain/auth/google.server";
import { itemPrismaEntity } from "~/domain/item/item.prisma.entity.server";
import { getAvailableItemUnits } from "~/domain/item/item-units.server";
import {
  deleteStockMovement,
  listStockMovementImportMovements,
  rollbackStockMovementImportBatchLine,
  setBatchLineIgnored,
  updateStandaloneStockMovement,
} from "~/domain/stock-movement/stock-movement-import.server";
import { changeStockMovementItem } from "~/domain/stock-movement/stock-movement-change-item.server";
import { badRequest, ok, serverError } from "~/utils/http-response.server";

export const meta: MetaFunction = () => [
  { title: "Admin | Movimentações de estoque" },
];

const PAGE_SIZE = 50;

function str(value: FormDataEntryValue | string | null) {
  return String(value || "").trim();
}

function parsePage(value: string | null) {
  const parsed = Number(value || "1");
  if (!Number.isFinite(parsed)) return 1;
  return Math.max(1, Math.floor(parsed));
}

function parseYmdStart(value: string) {
  if (!value) return null;
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) return null;
  return new Date(year, month - 1, day, 0, 0, 0, 0);
}

function parseYmdEnd(value: string) {
  if (!value) return null;
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) return null;
  return new Date(year, month - 1, day, 23, 59, 59, 999);
}

function parseDateTimeLocal(value: string) {
  if (!value) return null;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed;
}

function optionalNumber(value: FormDataEntryValue | null) {
  const raw = str(value).replace(",", ".");
  if (!raw) return null;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : NaN;
}

function normalizeUnit(value: unknown) {
  const normalized = String(value || "")
    .trim()
    .toUpperCase();
  return normalized || null;
}

function getItemTargetUnit(item: any) {
  return normalizeUnit(item?.consumptionUm || item?.purchaseUm);
}

function findMeasurementConversion(
  measurementConversions: Array<{
    fromUnit: string;
    toUnit: string;
    factor: number;
  }>,
  fromUnit: string | null,
  toUnit: string | null
) {
  if (!fromUnit || !toUnit || fromUnit === toUnit) return null;

  for (const row of measurementConversions) {
    const rowFrom = normalizeUnit(row?.fromUnit);
    const rowTo = normalizeUnit(row?.toUnit);
    const factor = Number(row?.factor ?? NaN);
    if (!rowFrom || !rowTo || !(factor > 0)) continue;
    if (rowFrom === fromUnit && rowTo === toUnit)
      return { factor, mode: "direct" as const };
    if (rowFrom === toUnit && rowTo === fromUnit)
      return { factor, mode: "reverse" as const };
  }

  return null;
}

function resolveConvertedCostPreview(params: {
  costAmount: number | null;
  movementUnit: string | null;
  selectedItem: any;
  manualConversionFactor: unknown;
  measurementConversions: Array<{
    fromUnit: string;
    toUnit: string;
    factor: number;
  }>;
}) {
  const costAmount = Number(params.costAmount);
  const movementUnit = normalizeUnit(params.movementUnit);
  const targetUnit = getItemTargetUnit(params.selectedItem);
  if (
    !Number.isFinite(costAmount) ||
    costAmount <= 0 ||
    !movementUnit ||
    !targetUnit
  )
    return null;

  if (movementUnit === targetUnit) {
    return {
      convertedCostAmount: costAmount,
      targetUnit,
      conversionSource: "same-unit",
      conversionFactorUsed: 1,
    };
  }

  const manualFactor = Number(params.manualConversionFactor);
  if (manualFactor > 0) {
    return {
      convertedCostAmount: costAmount / manualFactor,
      targetUnit,
      conversionSource: "manual",
      conversionFactorUsed: manualFactor,
    };
  }

  const itemConsumptionUm = normalizeUnit(params.selectedItem?.consumptionUm);
  const itemPurchaseUm = normalizeUnit(params.selectedItem?.purchaseUm);
  const itemConversions: Array<{
    purchaseUm?: string | null;
    factor?: number | null;
  }> = Array.isArray(params.selectedItem?.ItemPurchaseConversion)
    ? params.selectedItem.ItemPurchaseConversion
    : [];
  const matchedConversion = itemConversions.find(
    (conversion) => normalizeUnit(conversion?.purchaseUm) === movementUnit
  );
  const matchedFactor = Number(matchedConversion?.factor ?? NaN);

  if (
    matchedConversion &&
    itemConsumptionUm &&
    targetUnit === itemConsumptionUm &&
    matchedFactor > 0
  ) {
    return {
      convertedCostAmount: costAmount / matchedFactor,
      targetUnit,
      conversionSource: "item_purchase_factor",
      conversionFactorUsed: matchedFactor,
    };
  }

  const itemFactor = Number(
    params.selectedItem?.purchaseToConsumptionFactor ?? NaN
  );
  if (itemPurchaseUm && itemConsumptionUm && itemFactor > 0) {
    if (movementUnit === itemPurchaseUm && targetUnit === itemConsumptionUm) {
      return {
        convertedCostAmount: costAmount / itemFactor,
        targetUnit,
        conversionSource: "item_purchase_factor",
        conversionFactorUsed: itemFactor,
      };
    }
    if (movementUnit === itemConsumptionUm && targetUnit === itemPurchaseUm) {
      return {
        convertedCostAmount: costAmount * itemFactor,
        targetUnit,
        conversionSource: "item_purchase_factor_reverse",
        conversionFactorUsed: itemFactor,
      };
    }
  }

  const measured = findMeasurementConversion(
    params.measurementConversions,
    movementUnit,
    targetUnit
  );
  if (measured) {
    return {
      convertedCostAmount:
        measured.mode === "direct"
          ? costAmount / measured.factor
          : costAmount * measured.factor,
      targetUnit,
      conversionSource:
        measured.mode === "direct"
          ? "measurement_conversion_direct"
          : "measurement_conversion_reverse",
      conversionFactorUsed: measured.factor,
    };
  }

  return null;
}

async function loadMeasurementConversions(db: any) {
  const rows =
    typeof db.measurementUnitConversion?.findMany === "function"
      ? await db.measurementUnitConversion.findMany({
          where: { active: true },
          select: {
            factor: true,
            FromUnit: { select: { code: true } },
            ToUnit: { select: { code: true } },
          },
        })
      : [];

  return (rows as Array<any>)
    .map((row) => ({
      fromUnit: String(row.FromUnit?.code || "").toUpperCase(),
      toUnit: String(row.ToUnit?.code || "").toUpperCase(),
      factor: Number(row.factor),
    }))
    .filter(
      (row) =>
        row.fromUnit &&
        row.toUnit &&
        Number.isFinite(row.factor) &&
        row.factor > 0
    );
}

function rollbackFailureMessage(result: {
  deleted?: number;
  conflicts?: number;
  errors?: number;
}) {
  if (Number(result?.deleted || 0) > 0) return null;
  if (Number(result?.conflicts || 0) > 0) {
    return "Não foi possível reverter esta movimentação porque o custo atual do item já não aponta mais para esta importação.";
  }
  if (Number(result?.errors || 0) > 0) {
    return "Não foi possível concluir a reversão desta movimentação.";
  }
  return "A reversão desta movimentação não produziu alterações.";
}

function buildPageHref(filters: {
  q: string;
  movementId: string;
  lineId: string;
  supplier: string;
  item: string;
  itemId: string;
  from: string;
  to: string;
  status: string;
  page: number;
}) {
  const searchParams = new URLSearchParams();
  if (filters.q) searchParams.set("q", filters.q);
  if (filters.movementId) searchParams.set("movementId", filters.movementId);
  if (filters.lineId) searchParams.set("lineId", filters.lineId);
  if (filters.supplier) searchParams.set("supplier", filters.supplier);
  if (filters.item) searchParams.set("item", filters.item);
  if (filters.itemId) searchParams.set("itemId", filters.itemId);
  if (filters.from) searchParams.set("from", filters.from);
  if (filters.to) searchParams.set("to", filters.to);
  if (filters.status && filters.status !== "active")
    searchParams.set("status", filters.status);
  if (filters.page > 1) searchParams.set("page", String(filters.page));
  return `/admin/stock-movements?${searchParams.toString()}`;
}

export async function loader({ request }: LoaderFunctionArgs) {
  try {
    const url = new URL(request.url);
    const q = str(url.searchParams.get("q"));
    const movementId = str(url.searchParams.get("movementId"));
    const lineId = str(url.searchParams.get("lineId"));
    const supplier = str(url.searchParams.get("supplier"));
    const item = str(url.searchParams.get("item"));
    const itemId = str(url.searchParams.get("itemId"));
    const from = str(url.searchParams.get("from"));
    const to = str(url.searchParams.get("to"));
    const requestedStatus = str(url.searchParams.get("status"));
    const status =
      requestedStatus === "all" || requestedStatus === "deleted"
        ? requestedStatus
        : "active";
    const page = parsePage(url.searchParams.get("page"));

    const items = Promise.resolve(
      (itemPrismaEntity.client as any).item.findMany({
        select: {
          id: true,
          name: true,
          classification: true,
          purchaseUm: true,
          consumptionUm: true,
        },
        orderBy: { name: "asc" },
      })
    ) as Promise<ItemFilterOption[]>;

    const result = await listStockMovementImportMovements({
      q,
      movementId,
      lineId,
      supplier,
      item,
      itemId,
      from: parseYmdStart(from),
      to: parseYmdEnd(to),
      status: status as "active" | "deleted" | "all",
      page,
      pageSize: PAGE_SIZE,
    });

    return defer({
      status: 200,
      items,
      payload: {
        ...result,
        filters: {
          q,
          movementId,
          lineId,
          supplier,
          item,
          itemId,
          from,
          to,
          status,
        },
      },
    });
  } catch (error) {
    return serverError(error);
  }
}

export async function action({ request }: ActionFunctionArgs) {
  try {
    const user = await authenticator.isAuthenticated(request);
    if (!user) return badRequest("Não autenticado");

    const formData = await request.formData();
    const _action = str(formData.get("_action"));
    let batchId = str(formData.get("batchId"));
    let lineId = str(formData.get("lineId"));
    const movementId = str(formData.get("movementId"));
    const actor = String(
      (user as any)?.email || (user as any)?.name || "admin"
    );

    if ((!batchId || !lineId) && movementId) {
      const db = itemPrismaEntity.client as any;
      const movement = await db.stockMovement.findUnique({
        where: { id: movementId },
        select: {
          id: true,
          importBatchId: true,
          importLineId: true,
        },
      });
      if (!movement) return badRequest("Movimentação inválida");
      batchId = str(movement.importBatchId);
      lineId = str(movement.importLineId);
    }

    // Edits, and anything on a detached movement, ignore the import.
    const current = movementId
      ? await (itemPrismaEntity.client as any).stockMovement.findUnique({
          where: { id: movementId },
          select: { itemId: true, metadata: true },
        })
      : null;
    if (
      _action === "movement-edit-line" ||
      current?.metadata?.detachedFromImport
    ) {
      batchId = "";
      lineId = "";
    }

    if (_action === "movement-delete") {
      if (!movementId) return badRequest("Movimentação inválida");
      if (batchId && lineId) {
        const result = await rollbackStockMovementImportBatchLine({
          batchId,
          lineId,
          actor,
          allowDeleteWithoutCostRollback: true,
        });
        const rollbackError = rollbackFailureMessage(result);
        if (rollbackError) return badRequest(rollbackError);
        return ok({
          deletedMovementId: movementId,
          message:
            Number((result as any)?.deletedWithoutCostRollback || 0) > 0
              ? "Movimentação eliminada. A linha do lote voltou para pronta para importar, mas o custo atual foi preservado porque já havia alterações posteriores."
              : "Movimentação eliminada. A linha do lote voltou para pronta para importar novamente.",
        });
      }

      const result = await deleteStockMovement({ movementId, actor });
      return ok({
        deletedMovementId: movementId,
        message: (result as any)?.alreadyDeleted
          ? "Movimentação já estava eliminada."
          : "Movimentação eliminada.",
      });
    }

    if (_action === "movement-rollback-line") {
      if (!batchId || !lineId) return badRequest("Movimentação inválida");
      const result = await rollbackStockMovementImportBatchLine({
        batchId,
        lineId,
        actor,
        allowDeleteWithoutCostRollback: true,
      });
      const rollbackError = rollbackFailureMessage(result);
      if (rollbackError) return badRequest(rollbackError);
      return ok({
        rolledBackMovementId: movementId || null,
        message:
          Number((result as any)?.deletedWithoutCostRollback || 0) > 0
            ? "Movimentação revertida para remapeamento. O custo atual do item anterior foi preservado porque já havia alterações posteriores."
            : "Movimentação revertida. A linha de origem já pode ser remapeada e editada novamente.",
      });
    }

    if (_action === "movement-rollback-and-ignore-line") {
      if (!batchId || !lineId) return badRequest("Movimentação inválida");
      const result = await rollbackStockMovementImportBatchLine({
        batchId,
        lineId,
        actor,
        allowDeleteWithoutCostRollback: true,
      });
      const rollbackError = rollbackFailureMessage(result);
      if (rollbackError) return badRequest(rollbackError);
      await setBatchLineIgnored({
        batchId,
        lineId,
        ignored: true,
      });
      return ok({
        rolledBackMovementId: movementId || null,
        ignoredLineId: lineId,
        message:
          Number((result as any)?.deletedWithoutCostRollback || 0) > 0
            ? "Movimentação removida do fluxo e linha ignorada. O custo atual do item foi preservado porque já havia alterações posteriores."
            : "Movimentação revertida e linha ignorada. Ela saiu do fluxo de importação deste lote.",
      });
    }

    if (_action !== "movement-edit-line") return badRequest("Ação inválida");

    const ingredientName = str(formData.get("ingredientName"));
    if (!ingredientName) return badRequest("Ingrediente é obrigatório");

    const costTotalAmount = optionalNumber(formData.get("costTotalAmount"));
    if (Number.isNaN(costTotalAmount))
      return badRequest("Custo total inválido");
    const qtyEntry = optionalNumber(formData.get("qtyEntry"));
    if (Number.isNaN(qtyEntry))
      return badRequest("Quantidade de entrada inválida");
    const qtyConsumption = optionalNumber(formData.get("qtyConsumption"));
    if (Number.isNaN(qtyConsumption))
      return badRequest("Quantidade de consumo inválida");
    const rawCostAmount = optionalNumber(formData.get("costAmount"));
    if (Number.isNaN(rawCostAmount))
      return badRequest("Custo unitário inválido");
    const costAmount =
      Number.isFinite(Number(costTotalAmount)) &&
      Number.isFinite(Number(qtyEntry)) &&
      Number(qtyEntry) > 0
        ? Number(costTotalAmount) / Number(qtyEntry)
        : rawCostAmount;
    if (
      costAmount != null &&
      (!Number.isFinite(costAmount) || costAmount <= 0)
    ) {
      return badRequest("Não foi possível calcular o custo unitário");
    }
    if (costAmount == null) return badRequest("Custo unitário inválido");
    const manualConversionFactor = optionalNumber(
      formData.get("manualConversionFactor")
    );
    if (Number.isNaN(manualConversionFactor))
      return badRequest("Fator manual inválido");

    const movementAtRaw = str(formData.get("movementAt"));
    const movementAt = movementAtRaw ? parseDateTimeLocal(movementAtRaw) : null;
    if (movementAtRaw && !movementAt)
      return badRequest("Data da movimentação inválida");
    const mappedItemId = str(formData.get("mappedItemId")) || null;
    const movementUnit =
      str(formData.get("movementUnit")).toUpperCase() || null;
    if (movementUnit) {
      const availableUnits = await getAvailableItemUnits(
        mappedItemId || undefined
      );
      if (!availableUnits.includes(movementUnit))
        return badRequest("UM do movimento inválida");
    }

    const db = itemPrismaEntity.client as any;

    {
      if (!movementId) return badRequest("Movimentação inválida");
      const selectedItem = mappedItemId
        ? await db.item.findUnique({
            where: { id: mappedItemId },
            select: {
              id: true,
              purchaseUm: true,
              consumptionUm: true,
              purchaseToConsumptionFactor: true,
              ItemPurchaseConversion: {
                select: { purchaseUm: true, factor: true },
              },
            },
          })
        : null;
      const targetUnit = selectedItem
        ? selectedItem.consumptionUm || selectedItem.purchaseUm || movementUnit
        : movementUnit;
      const conversion =
        selectedItem && movementUnit
          ? resolveConvertedCostPreview({
              costAmount: Number(costAmount),
              movementUnit,
              selectedItem,
              manualConversionFactor,
              measurementConversions: await loadMeasurementConversions(db),
            })
          : null;
      if (selectedItem && movementUnit && !conversion) {
        return badRequest(
          `Sem conversão automática de ${movementUnit} para ${
            targetUnit || "UM do item"
          }`
        );
      }
      if (mappedItemId && current && mappedItemId !== current.itemId) {
        await changeStockMovementItem({
          movementId,
          itemId: mappedItemId,
          actor,
          rememberItem: formData.get("rememberItem") === "on",
        });
      }
      await updateStandaloneStockMovement({
        movementId,
        actor,
        movementAt,
        invoiceNumber: str(formData.get("invoiceNumber")) || null,
        supplierId: str(formData.get("supplierId")) || null,
        supplierName: str(formData.get("supplierName")) || null,
        supplierCnpj: str(formData.get("supplierCnpj")) || null,
        quantityAmount: qtyEntry,
        quantityUnit: movementUnit,
        movementUnit,
        costAmount: Number(conversion?.convertedCostAmount ?? costAmount),
        costUnit:
          String(
            conversion?.targetUnit || targetUnit || movementUnit || ""
          ).trim() || null,
        costTotalAmount,
        rawCostAmount: Number(costAmount),
        conversionSource: conversion?.conversionSource || null,
        conversionFactorUsed: conversion?.conversionFactorUsed ?? null,
        manualConversionFactor,
        motivo: str(formData.get("motivo")) || null,
        identification: str(formData.get("identification")) || null,
        observation: str(formData.get("observation")) || null,
      });

      return ok({
        updatedMovementId: movementId,
        message: "Movimentação atualizada.",
      });
    }
  } catch (error) {
    return serverError(error);
  }
}

export default function AdminStockMovementsRoute() {
  const loaderData = useLoaderData<typeof loader>();
  const navigation = useNavigation();
  const [searchParams] = useSearchParams();
  const payload = (loaderData as any)?.payload || {};
  const rows = (payload.rows || []) as any[];
  const pagination = payload.pagination || {
    page: 1,
    totalPages: 1,
    totalItems: 0,
  };
  const filters = payload.filters || {
    q: "",
    movementId: "",
    lineId: "",
    supplier: "",
    item: "",
    itemId: "",
    from: "",
    to: "",
    status: "active",
  };
  const isFiltering =
    navigation.state !== "idle" &&
    navigation.location?.pathname === "/admin/stock-movements";
  const currentPath = `/admin/stock-movements${
    searchParams.toString() ? `?${searchParams.toString()}` : ""
  }`;

  return (
    <Container fullWidth className=" px-4">
      <div className="flex flex-col gap-6">
        <section className="space-y-5 border-b border-slate-200/80 pb-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <Link
                to="/admin/stock-movements"
                className="inline-flex items-center gap-1.5 font-semibold text-slate-700 transition hover:text-slate-950"
              >
                <span className="flex size-5 items-center justify-center rounded-full border border-slate-200 text-slate-500">
                  <ChevronLeft size={12} />
                </span>
                voltar
              </Link>
              <span className="text-slate-300">/</span>
              <span className="font-medium text-slate-900">movimentações</span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Link
                to="/admin/stock-movements/new"
                className="inline-flex h-9 items-center justify-center gap-2 rounded-full bg-black px-4 text-sm font-semibold text-white transition hover:bg-slate-800"
              >
                <PlusCircle size={15} />
                Novo movimento
              </Link>
              <Link
                to="/admin/import-stock-movements"
                className="inline-flex h-9 items-center justify-center gap-2 rounded-full border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                Importação de movimentações
              </Link>
              <Link
                to="/admin/import-stock-movements/new"
                className="inline-flex h-9 items-center justify-center gap-2 rounded-full border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                <PlusCircle size={15} />
                Nova importação
              </Link>
            </div>
          </div>

          <div className="space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-950">
              Movimentações de estoque
            </h1>
            <p className="max-w-3xl text-sm text-slate-500">
              Analise entradas e saídas de estoque a partir da entidade
              principal de movimentação. A importação é apenas uma das origens
              possíveis.
            </p>
          </div>
        </section>

        <section>
          <Form
            key={searchParams.toString()}
            method="get"
            className="grid gap-3 md:grid-cols-2 xl:grid-cols-6"
          >
            <div className="xl:col-span-2">
              <Label
                htmlFor="q"
                className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-400"
              >
                Busca geral
              </Label>
              <Input
                id="q"
                name="q"
                defaultValue={filters.q}
                placeholder="documento, lote, fornecedor ou ingrediente"
                className="h-9"
              />
            </div>
            <div>
              <Label
                htmlFor="movementId"
                className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-400"
              >
                Movimentação ID
              </Label>
              <Input
                id="movementId"
                name="movementId"
                defaultValue={filters.movementId}
                placeholder="ID exato da movimentação"
                className="h-9"
              />
            </div>
            <div>
              <Label
                htmlFor="supplier"
                className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-400"
              >
                Fornecedor
              </Label>
              <Input
                id="supplier"
                name="supplier"
                defaultValue={filters.supplier}
                placeholder="Nome do fornecedor"
                className="h-9"
              />
            </div>
            <div>
              <Label className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-400">
                Item
              </Label>
              <Suspense
                fallback={
                  <Button
                    type="button"
                    variant="outline"
                    className="h-9 w-full justify-start font-normal"
                    disabled
                  >
                    Carregando itens...
                  </Button>
                }
              >
                <Await
                  resolve={(loaderData as any).items}
                  errorElement={
                    <p className="text-sm text-red-600">
                      Erro ao carregar itens.
                    </p>
                  }
                >
                  {(items: ItemFilterOption[]) => (
                    <ItemFilterSelect
                      items={items || []}
                      name="itemId"
                      defaultValue={filters.itemId}
                    />
                  )}
                </Await>
              </Suspense>
            </div>
            <div>
              <Label
                htmlFor="from"
                className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-400"
              >
                De
              </Label>
              <Input
                id="from"
                name="from"
                type="date"
                defaultValue={filters.from}
                className="h-9"
              />
            </div>
            <div>
              <Label
                htmlFor="to"
                className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-400"
              >
                Até
              </Label>
              <Input
                id="to"
                name="to"
                type="date"
                defaultValue={filters.to}
                className="h-9"
              />
            </div>
            <div>
              <Label
                htmlFor="status"
                className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-400"
              >
                Status
              </Label>
              <Select name="status" defaultValue={filters.status}>
                <SelectTrigger id="status" className="h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="active">Somente ativas</SelectItem>
                  <SelectItem value="deleted">Somente eliminadas</SelectItem>
                  <SelectItem value="all">Todas</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <Separator className="xl:col-span-6" />
            <div className="flex items-center gap-2 xl:col-span-6">
              <Button type="submit" disabled={isFiltering} size="sm">
                {isFiltering ? "Filtrando..." : "Aplicar filtros"}
              </Button>
              <Link
                to="/admin/stock-movements"
                className="inline-flex h-8 items-center justify-center rounded-md px-3 text-sm text-slate-500 hover:text-slate-800"
              >
                Limpar
              </Link>
            </div>
          </Form>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white">
          <div className="overflow-auto rounded-xl">
            <Table className="min-w-[1320px]">
              <StockMovementTableHeader />
              <TableBody>
                {rows.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={9}
                      className="px-3 py-10 text-center text-sm text-slate-500"
                    >
                      Nenhuma movimentação encontrada para os filtros
                      informados.
                    </TableCell>
                  </TableRow>
                ) : (
                  rows.map((row) => (
                    <StockMovementTableRow
                      key={row.id}
                      row={row}
                      returnTo={currentPath}
                    />
                  ))
                )}
              </TableBody>
            </Table>
          </div>

          <div className="flex flex-col gap-3 border-t border-slate-100 px-4 py-3 text-sm text-slate-600 md:flex-row md:items-center md:justify-between">
            <div>
              Página {pagination.page} de {pagination.totalPages}
            </div>
            <div className="flex items-center gap-2">
              <Link
                to={buildPageHref({
                  ...filters,
                  page: Math.max(1, pagination.page - 1),
                })}
                className={`inline-flex h-9 items-center justify-center rounded-md border px-3 ${
                  pagination.page <= 1
                    ? "pointer-events-none border-slate-100 text-slate-300"
                    : "border-slate-200 text-slate-700 hover:bg-slate-50"
                }`}
              >
                Anterior
              </Link>
              <Link
                to={buildPageHref({
                  ...filters,
                  page: Math.min(pagination.totalPages, pagination.page + 1),
                })}
                className={`inline-flex h-9 items-center justify-center rounded-md border px-3 ${
                  pagination.page >= pagination.totalPages
                    ? "pointer-events-none border-slate-100 text-slate-300"
                    : "border-slate-200 text-slate-700 hover:bg-slate-50"
                }`}
              >
                Próxima
              </Link>
            </div>
          </div>
        </section>
      </div>
    </Container>
  );
}
