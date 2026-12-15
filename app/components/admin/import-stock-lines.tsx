import { preservesLineDates } from "~/domain/stock-movement/stock-import-date-policy";
import { isCostIncrease } from "~/domain/stock-movement/cost-review";
import {
  Form,
  Link,
  useFetcher,
  useLocation,
  useOutletContext,
  useParams,
  useRevalidator,
} from "@remix-run/react";
import {
  EyeOff,
  Eye,
  Loader2,
  Pencil,
  RotateCcw,
  AlignJustify,
  Layers,
  X,
  Check,
  LayoutGrid,
  FileText,
  AlertTriangle,
  CheckCircle2,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { TwoLevelLineRow } from "~/components/admin/import-stock-two-level-row";
import { DecimalInput } from "~/components/inputs/inputs";
import { PendingConversionForm } from "~/components/admin/import-stock-conversion-form";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "~/components/ui/table";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "~/components/ui/tooltip";
import { cn } from "~/lib/utils";
import { ITEM_UNIT_OPTIONS } from "~/domain/item/item-units";
import type { AdminImportStockMovementsBatchOutletContext } from "~/routes/admin.import-stock-movements.$batchId";
import {
  formatDate,
  formatDocumentLabel,
  formatMoney,
  ImportBatchSubmitDialog,
  ItemSystemMapperCell,
  LINE_STATUS_GUIDE,
  statusBadgeClass,
  supplierReconciliationLabel,
} from "~/routes/admin.import-stock-movements.$batchId";


function formatDateTimeLocalValue(value: unknown) {
  if (!value) return "";
  const d = new Date(String(value));
  if (Number.isNaN(d.getTime())) return "";
  const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

function normalizeUnit(value: unknown) {
  const normalized = String(value || "")
    .trim()
    .toUpperCase();
  return normalized || null;
}

function parseDecimal(value: string) {
  const normalized = String(value || "")
    .trim()
    .replace(",", ".");
  const amount = Number(normalized);
  return Number.isFinite(amount) ? amount : NaN;
}

function formatDecimal(value: unknown) {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return "-";
  return amount.toLocaleString("pt-BR", {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  });
}

function buildBatchEditLineFormData({
  batchId,
  line,
  movementUnit,
  qtyEntry,
  costTotalAmount,
  manualConversionFactor,
  mappedItemId,
  approveCostReview = false,
  importAfterSave = false,
}: {
  batchId: string;
  line: any;
  movementUnit: string;
  qtyEntry?: number;
  costTotalAmount?: number;
  manualConversionFactor?: string;
  mappedItemId?: string | null;
  approveCostReview?: boolean;
  importAfterSave?: boolean;
}) {
  const parsedQtyEntry = Number(qtyEntry ?? line.qtyEntry ?? 0);
  const parsedCostTotalAmount = Number(
    costTotalAmount ?? line.costTotalAmount ?? 0
  );
  const derivedCostAmount =
    Number.isFinite(parsedQtyEntry) && parsedQtyEntry > 0
      ? parsedCostTotalAmount / parsedQtyEntry
      : null;
  const fd = new FormData();
  fd.set("_action", "batch-edit-line");
  fd.set("batchId", batchId);
  fd.set("lineId", line.id);
  fd.set("movementUnit", normalizeUnit(movementUnit) || "");
  fd.set("qtyEntry", String(parsedQtyEntry));
  fd.set(
    "costAmount",
    derivedCostAmount != null ? String(derivedCostAmount) : ""
  );
  fd.set("costTotalAmount", String(parsedCostTotalAmount));
  fd.set("manualConversionFactor", manualConversionFactor ?? "");
  fd.set("mappedItemId", mappedItemId || line.mappedItemId || "");
  fd.set("supplierId", line.supplierId || "");
  fd.set("supplierName", line.supplierName || "");
  fd.set("supplierCnpj", line.supplierCnpj || "");
  fd.set("movementAt", formatDateTimeLocalValue(line.movementAt));
  fd.set("ingredientName", line.ingredientName || "");
  fd.set("motivo", line.motivo || "");
  fd.set("invoiceNumber", line.invoiceNumber || "");
  fd.set("observation", line.observation || "");
  fd.set("autoApproveCostReview", approveCostReview ? "on" : "off");
  fd.set("importAfterSave", importAfterSave ? "on" : "off");
  return fd;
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

function hasCostDiscrepancy(
  line: any,
  itemCostHints: Record<
    string,
    { lastCostPerUnit: number | null; avgCostPerUnit: number | null }
  >
) {
  if (!line.mappedItemId) return false;
  if (line.status === "ignored" || line.status === "invalid") return false;
  const hint = itemCostHints[line.mappedItemId];
  if (!hint?.lastCostPerUnit || hint.lastCostPerUnit <= 0) return false;
  const converted = Number(line.convertedCostAmount);
  if (!Number.isFinite(converted) || converted <= 0) return false;
  return isCostIncrease(converted, hint.lastCostPerUnit);
}

function hasCostAmountDiscrepancy(
  costAmount: number | null | undefined,
  hint: { lastCostPerUnit: number | null; avgCostPerUnit: number | null } | null
) {
  if (!hint?.lastCostPerUnit || hint.lastCostPerUnit <= 0) return false;
  const converted = Number(costAmount);
  if (!Number.isFinite(converted) || converted <= 0) return false;
  return isCostIncrease(converted, hint.lastCostPerUnit);
}

function CostHistoryHint({
  hint,
  discrepancy,
}: {
  hint: {
    lastCostPerUnit: number | null;
    avgCostPerUnit: number | null;
  } | null;
  discrepancy: boolean;
}) {
  if (!hint || (hint.lastCostPerUnit == null && hint.avgCostPerUnit == null))
    return null;

  return (
    <div className="mt-1 flex flex-col gap-0.5 text-[10px] font-normal leading-tight">
      {hint.lastCostPerUnit != null ? (
        <div className={cn(discrepancy ? "text-red-500" : "text-slate-500")}>
          último: {formatMoney(hint.lastCostPerUnit)}
        </div>
      ) : null}
      {hint.avgCostPerUnit != null ? (
        <div className="text-slate-500">
          médio: {formatMoney(hint.avgCostPerUnit)}
        </div>
      ) : null}
    </div>
  );
}

function resolveItemUnitRows(item: any | null, linkedUnits: string[] = []) {
  if (!item) return [];
  const rows: Array<{
    unit: string;
    explanation: string;
    highlight?: boolean;
  }> = [];
  const seen = new Set<string>();
  const baseUnit = normalizeUnit(item.consumptionUm);

  if (baseUnit) {
    rows.push({
      unit: baseUnit,
      explanation: "base do estoque",
      highlight: true,
    });
    seen.add(baseUnit);
  }

  const purchaseUnit = normalizeUnit(item.purchaseUm);
  if (purchaseUnit && !seen.has(purchaseUnit)) {
    const factor = Number(item.purchaseToConsumptionFactor ?? NaN);
    rows.push({
      unit: purchaseUnit,
      explanation:
        factor > 0 && baseUnit
          ? `1 ${purchaseUnit} = ${factor.toLocaleString("pt-BR", {
              maximumFractionDigits: 4,
            })} ${baseUnit}`
          : "sem fator",
    });
    seen.add(purchaseUnit);
  }

  for (const conversion of item.ItemPurchaseConversion ?? []) {
    const unit = normalizeUnit(conversion?.purchaseUm);
    if (!unit || seen.has(unit)) continue;
    const factor = Number(conversion?.factor ?? NaN);
    rows.push({
      unit,
      explanation:
        factor > 0 && baseUnit
          ? `1 ${unit} = ${factor.toLocaleString("pt-BR", {
              maximumFractionDigits: 4,
            })} ${baseUnit}`
          : "sem fator",
    });
    seen.add(unit);
  }

  for (const linkedUnit of linkedUnits) {
    const unit = normalizeUnit(linkedUnit);
    if (!unit || seen.has(unit)) continue;
    rows.push({
      unit,
      explanation: "vinculada ao item",
    });
    seen.add(unit);
  }

  return rows;
}

function ItemUnitsHeaderSummary({
  item,
  linkedUnits = [],
  selectedUnit,
  isSaving = false,
  onUnitClick,
}: {
  item: any | null;
  linkedUnits?: string[];
  selectedUnit?: string | null;
  isSaving?: boolean;
  onUnitClick?: (unit: string) => void;
}) {
  const unitRows = useMemo(
    () => resolveItemUnitRows(item, linkedUnits),
    [item, linkedUnits]
  );
  const normalizedSelectedUnit = normalizeUnit(selectedUnit);

  return (
    <div className="min-w-0">
      {unitRows.length > 0 ? (
        <div className="pt-0.5">
          {unitRows.slice(0, 4).map((row) => (
            <button
              key={row.unit}
              type="button"
              disabled={!onUnitClick || isSaving}
              onClick={() => onUnitClick?.(row.unit)}
              className={cn(
                "grid w-full grid-cols-[52px_minmax(0,1fr)] gap-2 rounded px-1 py-0.5 text-left text-[11px] leading-tight transition",
                row.highlight
                  ? "font-semibold text-slate-800"
                  : "text-slate-600",
                onUnitClick &&
                  "hover:bg-white hover:text-slate-950 hover:shadow-sm disabled:cursor-wait disabled:opacity-60",
                normalizedSelectedUnit === row.unit &&
                  "bg-white text-slate-950 shadow-sm"
              )}
            >
              <span className="truncate">{row.unit}</span>
              <span className="truncate text-slate-500">{row.explanation}</span>
            </button>
          ))}
          {unitRows.length > 4 ? (
            <div className="mt-0.5 text-[10px] text-slate-400">
              +{unitRows.length - 4} UM(s)
            </div>
          ) : null}
        </div>
      ) : (
        <div className="text-[11px] leading-snug text-slate-500">
          {item
            ? "Item sem UM configurada."
            : "Vincule um item para ver as UMs disponíveis."}
        </div>
      )}
    </div>
  );
}

function EditableTwoLevelRow({
  line,
  items,
  itemCostHints,
  selectedBatchId,
  unitOptions,
  categories,
  itemUnitOptionsByItemId,
  measurementConversions,
  location,
  isEditing,
  showFactor,
  onStartEditing,
  onStopEditing,
}: {
  line: any;
  items: any[];
  itemCostHints: Record<
    string,
    { lastCostPerUnit: number | null; avgCostPerUnit: number | null }
  >;
  selectedBatchId: string;
  unitOptions: string[];
  categories: Array<{ id: string; name: string }>;
  itemUnitOptionsByItemId: Record<string, string[]>;
  measurementConversions: Array<{
    fromUnit: string;
    toUnit: string;
    factor: number;
  }>;
  location: { pathname: string; search: string };
  isEditing: boolean;
  showFactor: boolean;
  onStartEditing: () => void;
  onStopEditing: () => void;
}) {
  const fetcher = useFetcher<any>();
  const revalidator = useRevalidator();
  const hasSubmittedRef = useRef(false);
  const [movementUnitDraft, setMovementUnitDraft] = useState(
    String(line.movementUnit || line.unitEntry || "").toUpperCase()
  );
  const [qtyEntryDraft, setQtyEntryDraft] = useState(
    Number(line.qtyEntry ?? 0)
  );
  const [costTotalAmountDraft, setCostTotalAmountDraft] = useState(
    Number(line.costTotalAmount ?? 0)
  );
  const [manualConversionFactorDraft, setManualConversionFactorDraft] =
    useState(String(line.manualConversionFactor ?? ""));

  useEffect(() => {
    if (!hasSubmittedRef.current) return;
    if (fetcher.state !== "idle") return;
    if (fetcher.data?.status !== 200) return;
    if (fetcher.data?.payload?.updatedLineId !== line.id) return;
    hasSubmittedRef.current = false;
    revalidator.revalidate();
    if (fetcher.data?.payload?.updatedLineStatus === "pending_cost_review")
      return;
    onStopEditing();
  }, [fetcher.state, fetcher.data, line.id, revalidator, onStopEditing]);

  useEffect(() => {
    if (!isEditing) {
      setMovementUnitDraft(
        String(line.movementUnit || line.unitEntry || "").toUpperCase()
      );
      setQtyEntryDraft(Number(line.qtyEntry ?? 0));
      setCostTotalAmountDraft(Number(line.costTotalAmount ?? 0));
      setManualConversionFactorDraft(String(line.manualConversionFactor ?? ""));
    }
  }, [isEditing, line]);

  const isSaving = fetcher.state !== "idle";

  const derivedCostAmount =
    Number.isFinite(qtyEntryDraft) && qtyEntryDraft > 0
      ? costTotalAmountDraft / qtyEntryDraft
      : null;

  const selectedItem = useMemo(
    () => items.find((item: any) => item.id === line.mappedItemId) || null,
    [items, line.mappedItemId]
  );
  const availableMovementUnits = useMemo(() => {
    const merged = new Set<string>(ITEM_UNIT_OPTIONS);
    const linkedUnits = itemUnitOptionsByItemId[line.mappedItemId || ""] || [];
    for (const unit of linkedUnits) merged.add(unit);
    return Array.from(merged).sort((a, b) => a.localeCompare(b, "pt-BR"));
  }, [itemUnitOptionsByItemId, line.mappedItemId]);
  const conversionPreview = useMemo(() => {
    const movUnit = normalizeUnit(movementUnitDraft);
    const targetUnit = normalizeUnit(
      selectedItem?.consumptionUm || selectedItem?.purchaseUm
    );
    const costAmt = derivedCostAmount;
    const manualFactor = parseDecimal(manualConversionFactorDraft);

    if (!costAmt || costAmt <= 0 || !movUnit || !targetUnit) return null;
    if (movUnit === targetUnit)
      return {
        convertedCostAmount: costAmt,
        conversionSource: "same-unit",
        conversionFactorUsed: 1,
      };
    if (manualFactor > 0)
      return {
        convertedCostAmount: costAmt / manualFactor,
        conversionSource: "manual",
        conversionFactorUsed: manualFactor,
      };

    const itemConversions: Array<{ purchaseUm: string; factor: number }> =
      selectedItem?.ItemPurchaseConversion ?? [];
    const matchedConversion = itemConversions.find(
      (c) => normalizeUnit(c?.purchaseUm) === movUnit
    );
    if (
      matchedConversion &&
      targetUnit === normalizeUnit(selectedItem?.consumptionUm) &&
      Number(matchedConversion.factor) > 0
    ) {
      return {
        convertedCostAmount: costAmt / Number(matchedConversion.factor),
        conversionSource: "item_purchase_factor",
        conversionFactorUsed: Number(matchedConversion.factor),
      };
    }

    const itemFactor = Number(selectedItem?.purchaseToConsumptionFactor ?? NaN);
    const itemPurchaseUm = normalizeUnit(selectedItem?.purchaseUm);
    const itemConsumptionUm = normalizeUnit(selectedItem?.consumptionUm);
    if (itemFactor > 0 && itemPurchaseUm && itemConsumptionUm) {
      if (movUnit === itemPurchaseUm && targetUnit === itemConsumptionUm)
        return {
          convertedCostAmount: costAmt / itemFactor,
          conversionSource: "item_purchase_factor",
          conversionFactorUsed: itemFactor,
        };
      if (movUnit === itemConsumptionUm && targetUnit === itemPurchaseUm)
        return {
          convertedCostAmount: costAmt * itemFactor,
          conversionSource: "item_purchase_factor_reverse",
          conversionFactorUsed: itemFactor,
        };
    }

    const measured = findMeasurementConversion(
      measurementConversions,
      movUnit,
      targetUnit
    );
    if (measured)
      return {
        convertedCostAmount:
          measured.mode === "direct"
            ? costAmt / measured.factor
            : costAmt * measured.factor,
        conversionSource:
          measured.mode === "direct"
            ? "measurement_conversion_direct"
            : "measurement_conversion_reverse",
        conversionFactorUsed: measured.factor,
      };

    return null;
  }, [
    derivedCostAmount,
    manualConversionFactorDraft,
    measurementConversions,
    movementUnitDraft,
    selectedItem,
  ]);

  function handleSave({
    approveCostReview = false,
  }: { approveCostReview?: boolean } = {}) {
    hasSubmittedRef.current = true;
    const fd = new FormData();
    fd.set("_action", "batch-edit-line");
    fd.set("batchId", selectedBatchId);
    fd.set("lineId", line.id);
    fd.set("movementUnit", movementUnitDraft);
    fd.set("qtyEntry", String(qtyEntryDraft));
    fd.set(
      "costAmount",
      derivedCostAmount != null ? String(derivedCostAmount) : ""
    );
    fd.set("costTotalAmount", String(costTotalAmountDraft));
    fd.set("manualConversionFactor", manualConversionFactorDraft);
    fd.set("mappedItemId", line.mappedItemId || "");
    fd.set("supplierId", line.supplierId || "");
    fd.set("supplierName", line.supplierName || "");
    fd.set("supplierCnpj", line.supplierCnpj || "");
    fd.set("movementAt", formatDateTimeLocalValue(line.movementAt));
    fd.set("ingredientName", line.ingredientName || "");
    fd.set("motivo", line.motivo || "");
    fd.set("invoiceNumber", line.invoiceNumber || "");
    fd.set("observation", line.observation || "");
    fd.set("autoApproveCostReview", approveCostReview ? "on" : "off");
    fd.set("importAfterSave", "off");
    fetcher.submit(fd, {
      method: "post",
      action: `/admin/import-stock-movements/${selectedBatchId}`,
    });
  }

  function handleCancel() {
    setMovementUnitDraft(
      String(line.movementUnit || line.unitEntry || "").toUpperCase()
    );
    setQtyEntryDraft(Number(line.qtyEntry ?? 0));
    setCostTotalAmountDraft(Number(line.costTotalAmount ?? 0));
    setManualConversionFactorDraft(String(line.manualConversionFactor ?? ""));
    onStopEditing();
  }

  const hint = itemCostHints[line.mappedItemId] ?? null;
  const discrepancy = hasCostDiscrepancy(line, itemCostHints);
  const displayConvertedCost = isEditing
    ? conversionPreview?.convertedCostAmount ?? null
    : line.convertedCostAmount;
  const editDisplayCostAmount =
    conversionPreview?.convertedCostAmount ?? derivedCostAmount;
  const editDiscrepancy = hasCostAmountDiscrepancy(editDisplayCostAmount, hint);
  const displayTargetUnit = isEditing
    ? normalizeUnit(selectedItem?.consumptionUm || selectedItem?.purchaseUm)
    : line.targetUnit;
  const requiresCostApproval = line.status === "pending_cost_review";

  return (
    <TwoLevelLineRow
      rowNumber={line.rowNumber}
      isActive={isEditing}
      canMovementRowClick={!isEditing}
      onMovementRowClick={() => onStartEditing()}
      spacingAfter
      archiveCells={
        <>
          <TableCell className="min-w-[260px] px-3 py-3 text-xs">
            <a
              href={`https://www.google.com/search?tbm=isch&q=${encodeURIComponent(
                String(line.ingredientName || "").trim()
              )}`}
              target="_blank"
              rel="noreferrer"
              className="font-medium text-slate-900 hover:text-slate-700 hover:underline hover:underline-offset-2"
            >
              {line.ingredientName || "-"}
            </a>
            <div className="text-slate-500">
              {formatDate(line.movementAt)} • Doc.{" "}
              {formatDocumentLabel(line.invoiceNumber)}
            </div>
            {line.motivo ? (
              <div className="text-slate-400">{line.motivo}</div>
            ) : null}
          </TableCell>
          <TableCell className="px-3 py-3 text-xs text-slate-700">
            {line.movementUnit || line.unitEntry || "-"}
          </TableCell>
          <TableCell className="px-3 py-3 text-right font-mono text-xs tabular-nums text-slate-700">
            {formatDecimal(line.qtyEntry)}
          </TableCell>
          <TableCell className="px-3 py-3 text-right font-mono text-xs tabular-nums text-slate-700">
            {formatMoney(line.costAmount)}
          </TableCell>
          <TableCell className="px-3 py-3 text-right font-mono text-xs tabular-nums text-slate-700">
            {formatMoney(line.costTotalAmount)}
          </TableCell>
          {showFactor ? (
            <TableCell className="px-3 py-3 text-xs text-slate-400">
              -
            </TableCell>
          ) : null}
          <TableCell className="px-3 py-3 text-xs text-slate-400">-</TableCell>
          <TableCell className="px-3 py-3" />
        </>
      }
      movementCells={
        <>
          <TableCell className="min-w-[280px] px-3 py-3 pl-8 text-xs">
            <div className="text-slate-500">
              {line.supplierName || "-"} • {supplierReconciliationLabel(line)}
            </div>
            {line.status === "ignored" ? (
              <span className="text-slate-400">ignorada</span>
            ) : (
              <ItemSystemMapperCell
                line={line}
                items={items}
                batchId={selectedBatchId}
                unitOptions={unitOptions}
                itemUnitOptionsByItemId={itemUnitOptionsByItemId}
                categories={categories}
                costHint={hint}
                showCostHint={false}
                onItemSelected={onStartEditing}
              />
            )}
          </TableCell>
          <TableCell className="min-w-[120px] px-3 py-3 text-xs text-slate-700">
            {isEditing ? (
              <>
                <input
                  type="hidden"
                  name="movementUnit"
                  value={movementUnitDraft}
                />
                <Select
                  value={movementUnitDraft || "__EMPTY__"}
                  onValueChange={(v) =>
                    setMovementUnitDraft(v === "__EMPTY__" ? "" : v)
                  }
                >
                  <SelectTrigger className="h-8 bg-white text-xs">
                    <SelectValue placeholder="UM" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__EMPTY__">Selecionar...</SelectItem>
                    {availableMovementUnits.map((unit) => (
                      <SelectItem key={unit} value={unit}>
                        {unit}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </>
            ) : (
              displayTargetUnit || "-"
            )}
          </TableCell>
          <TableCell className="min-w-[120px] px-3 py-3 text-right font-mono text-xs tabular-nums text-slate-700">
            {isEditing ? (
              <DecimalInput
                name="qtyEntry"
                defaultValue={qtyEntryDraft}
                onValueChange={setQtyEntryDraft}
                fractionDigits={3}
                className="w-full bg-white"
              />
            ) : (
              formatDecimal(line.qtyConsumption)
            )}
          </TableCell>
          <TableCell className="min-w-[130px] px-3 py-3 text-right font-mono text-xs tabular-nums">
            {isEditing ? (
              <div className="space-y-0.5 text-right">
                <div
                  className={cn(
                    editDiscrepancy
                      ? "text-red-600"
                      : editDisplayCostAmount != null
                      ? "text-slate-700"
                      : "text-slate-400"
                  )}
                >
                  {editDisplayCostAmount != null
                    ? formatMoney(editDisplayCostAmount)
                    : "-"}
                  <CostHistoryHint hint={hint} discrepancy={editDiscrepancy} />
                </div>
              </div>
            ) : (
              <div
                className={cn(discrepancy ? "text-red-600" : "text-slate-700")}
              >
                {displayConvertedCost != null
                  ? formatMoney(displayConvertedCost)
                  : "-"}
                <CostHistoryHint hint={hint} discrepancy={discrepancy} />
              </div>
            )}
          </TableCell>
          <TableCell className="min-w-[130px] px-3 py-3 text-right font-mono text-xs tabular-nums text-slate-700">
            {isEditing ? (
              <DecimalInput
                name="costTotalAmount"
                defaultValue={costTotalAmountDraft}
                onValueChange={setCostTotalAmountDraft}
                fractionDigits={2}
                className="w-full bg-white"
              />
            ) : (
              formatMoney(line.costTotalAmount)
            )}
          </TableCell>
          {showFactor ? (
            <TableCell className="px-3 py-3 text-xs text-slate-700">
              {line.status === "ignored" ? (
                <span className="text-slate-400">-</span>
              ) : line.status === "pending_conversion" && !isEditing ? (
                <PendingConversionForm batchId={selectedBatchId} line={line} />
              ) : isEditing ? (
                <div className="space-y-1">
                  <Input
                    name="manualConversionFactor"
                    value={manualConversionFactorDraft}
                    onChange={(e) =>
                      setManualConversionFactorDraft(e.currentTarget.value)
                    }
                    placeholder="fator manual"
                    className="h-8 w-24 bg-white text-xs"
                  />
                  {derivedCostAmount != null && (
                    <div className="text-[11px] text-slate-500">
                      unit: {formatMoney(derivedCostAmount)}
                    </div>
                  )}
                </div>
              ) : (
                <>
                  {line.conversionFactorUsed ? (
                    <div className="font-mono">
                      {Number(line.conversionFactorUsed).toFixed(4)}
                    </div>
                  ) : null}
                  <div className="text-slate-500">
                    {line.conversionSource || "-"}
                  </div>
                </>
              )}
            </TableCell>
          ) : null}
          <TableCell className="px-3 py-3 text-xs">
            <LineStatusBadge line={line} />
            {line.errorMessage ? (
              <div className="mt-1 max-w-[180px] text-[11px] text-red-700">
                {line.errorMessage}
              </div>
            ) : null}
          </TableCell>
          <TableCell className="w-20 px-2 py-3">
            <div className="flex flex-col items-center gap-1">
              {isEditing ? (
                <>
                  {requiresCostApproval ? (
                    <Button
                      type="button"
                      variant="outline"
                      className="h-7 border-amber-300 bg-amber-50 px-2 text-[11px] font-bold text-amber-800 hover:bg-amber-100"
                      onClick={() => handleSave({ approveCostReview: true })}
                      disabled={isSaving}
                    >
                      {isSaving ? (
                        <Loader2 className="mr-1 h-3 w-3 animate-spin" />
                      ) : (
                        <Check className="mr-1 h-3 w-3" />
                      )}
                      Salvar e aprovar
                    </Button>
                  ) : (
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          className="h-7 w-7 border-emerald-300 hover:bg-emerald-50"
                          onClick={() => handleSave()}
                          disabled={isSaving}
                        >
                          {isSaving ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                          )}
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>Salvar ajustes</TooltipContent>
                    </Tooltip>
                  )}
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="h-7 w-7"
                        onClick={handleCancel}
                        disabled={isSaving}
                      >
                        <X className="h-3.5 w-3.5" />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>Cancelar</TooltipContent>
                  </Tooltip>
                </>
              ) : (
                <>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="h-7 w-7"
                        onClick={() => onStartEditing()}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>Editar linha</TooltipContent>
                  </Tooltip>
                  <Form
                    method="post"
                    action={`/admin/import-stock-movements/${selectedBatchId}`}
                    preventScrollReset
                  >
                    <input
                      type="hidden"
                      name="_action"
                      value={
                        line.status === "ignored"
                          ? "batch-unignore-line"
                          : "batch-ignore-line"
                      }
                    />
                    <input
                      type="hidden"
                      name="batchId"
                      value={selectedBatchId}
                    />
                    <input type="hidden" name="lineId" value={line.id} />
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          type="submit"
                          variant="outline"
                          size="icon"
                          className="h-7 w-7"
                        >
                          {line.status === "ignored" ? (
                            <Eye className="h-3.5 w-3.5" />
                          ) : (
                            <EyeOff className="h-3.5 w-3.5" />
                          )}
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>
                        {line.status === "ignored" ? "Reativar" : "Ignorar"}
                      </TooltipContent>
                    </Tooltip>
                  </Form>
                  {line.status === "error" ? (
                    <Form
                      method="post"
                      action={`/admin/import-stock-movements/${selectedBatchId}`}
                      preventScrollReset
                    >
                      <input
                        type="hidden"
                        name="_action"
                        value="batch-retry-line-error"
                      />
                      <input
                        type="hidden"
                        name="batchId"
                        value={selectedBatchId}
                      />
                      <input type="hidden" name="lineId" value={line.id} />
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            type="submit"
                            variant="outline"
                            size="icon"
                            className="h-7 w-7"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>Retentar</TooltipContent>
                      </Tooltip>
                    </Form>
                  ) : null}
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        asChild
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                      >
                        <Link
                          to={`/admin/import-stock-movements/${selectedBatchId}/line/${
                            line.id
                          }?returnTo=${encodeURIComponent(
                            `${location.pathname}${location.search}`
                          )}`}
                          target="_blank"
                          rel="noreferrer"
                        >
                          <Layers className="h-3.5 w-3.5" />
                        </Link>
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>Ver detalhe completo</TooltipContent>
                  </Tooltip>
                </>
              )}
            </div>
          </TableCell>
        </>
      }
    />
  );
}

function LineStatusBadge({ line }: { line: any }) {
  if (line.status !== "pending_cost_review") {
    return (
      <Badge
        variant="outline"
        className={statusBadgeClass(String(line.status))}
      >
        {line.status}
      </Badge>
    );
  }

  return (
    <Badge variant="outline" className={statusBadgeClass(String(line.status))}>
      Revisar custo
    </Badge>
  );
}

function CardHeaderStatus({ status }: { status: string }) {
  const config: Record<string, { label: string; className: string }> = {
    ready: {
      label: "Pronta para importar",
      className: "bg-emerald-500 text-white",
    },
    imported: {
      label: "Importado",
      className: "border border-blue-200 bg-blue-50 text-blue-700",
    },
    pending_mapping: {
      label: "Pend. vínculo",
      className: "bg-red-500 text-white",
    },
    pending_supplier: {
      label: "Pend. fornecedor",
      className: "bg-amber-500 text-white",
    },
    pending_conversion: {
      label: "Pend. conversão",
      className: "bg-amber-500 text-white",
    },
    pending_cost_review: {
      label: "Revisar custo",
      className: "bg-amber-500 text-white",
    },
    skipped_duplicate: {
      label: "Duplicado",
      className: "border border-amber-400 bg-amber-50 text-amber-700",
    },
    ignored: {
      label: "Ignorado",
      className: "border border-slate-300 bg-slate-100 text-slate-600",
    },
    invalid: {
      label: "Inválido",
      className: "border border-red-300 bg-red-50 text-red-600",
    },
    error: { label: "Erro", className: "bg-red-500 text-white" },
  };
  const { label, className } = config[status] || {
    label: status,
    className: "border border-slate-200 bg-white text-slate-600",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-3 py-1 text-[11px] font-bold uppercase tracking-wider",
        className
      )}
    >
      {label}
    </span>
  );
}

function LineCard({
  line,
  items,
  itemCostHints,
  batchId,
  unitOptions,
  categories,
  itemUnitOptionsByItemId,
  lastEntryMovementUnitByItemId,
  measurementConversions,
  location,
  isEditing,
  showFactor,
  mobile = false,
  onStartEditing,
  onStopEditing,
}: {
  line: any;
  items: any[];
  itemCostHints: Record<
    string,
    { lastCostPerUnit: number | null; avgCostPerUnit: number | null }
  >;
  batchId: string;
  unitOptions: string[];
  categories: Array<{ id: string; name: string }>;
  itemUnitOptionsByItemId: Record<string, string[]>;
  lastEntryMovementUnitByItemId: Record<string, string | null>;
  measurementConversions: Array<{
    fromUnit: string;
    toUnit: string;
    factor: number;
  }>;
  location: { pathname: string; search: string };
  isEditing: boolean;
  showFactor: boolean;
  mobile?: boolean;
  onStartEditing: () => void;
  onStopEditing: () => void;
}) {
  const fetcher = useFetcher<any>();
  const revalidator = useRevalidator();
  const hasSubmittedRef = useRef(false);
  const [noteDetailsOpen, setNoteDetailsOpen] = useState(false);

  const [movementUnitDraft, setMovementUnitDraft] = useState(
    String(line.movementUnit || line.unitEntry || "").toUpperCase()
  );
  const [qtyEntryDraft, setQtyEntryDraft] = useState(
    Number(line.qtyEntry ?? 0)
  );
  const [costTotalAmountDraft, setCostTotalAmountDraft] = useState(
    Number(line.costTotalAmount ?? 0)
  );
  const [manualConversionFactorDraft, setManualConversionFactorDraft] =
    useState(String(line.manualConversionFactor ?? ""));

  useEffect(() => {
    if (!hasSubmittedRef.current) return;
    if (fetcher.state !== "idle") return;
    if (fetcher.data?.status !== 200) return;
    if (fetcher.data?.payload?.updatedLineId !== line.id) return;
    hasSubmittedRef.current = false;
    revalidator.revalidate();
    if (fetcher.data?.payload?.updatedLineStatus === "pending_cost_review")
      return;
    onStopEditing();
  }, [fetcher.state, fetcher.data, line.id, revalidator, onStopEditing]);

  useEffect(() => {
    if (!isEditing) {
      setMovementUnitDraft(
        String(line.movementUnit || line.unitEntry || "").toUpperCase()
      );
      setQtyEntryDraft(Number(line.qtyEntry ?? 0));
      setCostTotalAmountDraft(Number(line.costTotalAmount ?? 0));
      setManualConversionFactorDraft(String(line.manualConversionFactor ?? ""));
    }
  }, [isEditing, line]);

  const isSaving = fetcher.state !== "idle";

  const derivedCostAmount =
    Number.isFinite(qtyEntryDraft) && qtyEntryDraft > 0
      ? costTotalAmountDraft / qtyEntryDraft
      : null;

  const selectedItem = useMemo(
    () => items.find((item: any) => item.id === line.mappedItemId) || null,
    [items, line.mappedItemId]
  );

  const availableMovementUnits = useMemo(() => {
    const merged = new Set<string>(ITEM_UNIT_OPTIONS);
    const linkedUnits = itemUnitOptionsByItemId[line.mappedItemId || ""] || [];
    for (const unit of linkedUnits) merged.add(unit);
    return Array.from(merged).sort((a, b) => a.localeCompare(b, "pt-BR"));
  }, [itemUnitOptionsByItemId, line.mappedItemId]);
  const rawLastEntryMovementUnit = normalizeUnit(
    lastEntryMovementUnitByItemId[line.mappedItemId || ""]
  );
  const selectedItemUnitRows = useMemo(
    () =>
      resolveItemUnitRows(
        selectedItem,
        itemUnitOptionsByItemId[line.mappedItemId || ""] || []
      ),
    [itemUnitOptionsByItemId, line.mappedItemId, selectedItem]
  );
  const lastEntryMovementUnit =
    rawLastEntryMovementUnit &&
    availableMovementUnits.includes(rawLastEntryMovementUnit)
      ? rawLastEntryMovementUnit
      : null;

  const conversionPreview = useMemo(() => {
    const movUnit = normalizeUnit(movementUnitDraft);
    const targetUnit = normalizeUnit(
      selectedItem?.consumptionUm || selectedItem?.purchaseUm
    );
    const costAmt = derivedCostAmount;
    const manualFactor = parseDecimal(manualConversionFactorDraft);
    if (!costAmt || costAmt <= 0 || !movUnit || !targetUnit) return null;
    if (movUnit === targetUnit)
      return {
        convertedCostAmount: costAmt,
        conversionSource: "same-unit",
        conversionFactorUsed: 1,
      };
    if (manualFactor > 0)
      return {
        convertedCostAmount: costAmt / manualFactor,
        conversionSource: "manual",
        conversionFactorUsed: manualFactor,
      };
    const itemConversions: Array<{ purchaseUm: string; factor: number }> =
      selectedItem?.ItemPurchaseConversion ?? [];
    const matchedConversion = itemConversions.find(
      (c) => normalizeUnit(c?.purchaseUm) === movUnit
    );
    if (
      matchedConversion &&
      targetUnit === normalizeUnit(selectedItem?.consumptionUm) &&
      Number(matchedConversion.factor) > 0
    ) {
      return {
        convertedCostAmount: costAmt / Number(matchedConversion.factor),
        conversionSource: "item_purchase_factor",
        conversionFactorUsed: Number(matchedConversion.factor),
      };
    }
    const itemFactor = Number(selectedItem?.purchaseToConsumptionFactor ?? NaN);
    const itemPurchaseUm = normalizeUnit(selectedItem?.purchaseUm);
    const itemConsumptionUm = normalizeUnit(selectedItem?.consumptionUm);
    if (itemFactor > 0 && itemPurchaseUm && itemConsumptionUm) {
      if (movUnit === itemPurchaseUm && targetUnit === itemConsumptionUm)
        return {
          convertedCostAmount: costAmt / itemFactor,
          conversionSource: "item_purchase_factor",
          conversionFactorUsed: itemFactor,
        };
      if (movUnit === itemConsumptionUm && targetUnit === itemPurchaseUm)
        return {
          convertedCostAmount: costAmt * itemFactor,
          conversionSource: "item_purchase_factor_reverse",
          conversionFactorUsed: itemFactor,
        };
    }
    const measured = findMeasurementConversion(
      measurementConversions,
      movUnit,
      targetUnit
    );
    if (measured)
      return {
        convertedCostAmount:
          measured.mode === "direct"
            ? costAmt / measured.factor
            : costAmt * measured.factor,
        conversionSource:
          measured.mode === "direct"
            ? "measurement_conversion_direct"
            : "measurement_conversion_reverse",
        conversionFactorUsed: measured.factor,
      };
    return null;
  }, [
    derivedCostAmount,
    manualConversionFactorDraft,
    measurementConversions,
    movementUnitDraft,
    selectedItem,
  ]);

  function handleSave({
    approveCostReview = false,
  }: { approveCostReview?: boolean } = {}) {
    hasSubmittedRef.current = true;
    const fd = buildBatchEditLineFormData({
      batchId,
      line,
      movementUnit: movementUnitDraft,
      qtyEntry: qtyEntryDraft,
      costTotalAmount: costTotalAmountDraft,
      manualConversionFactor: manualConversionFactorDraft,
      mappedItemId: line.mappedItemId || "",
      approveCostReview,
    });
    fetcher.submit(fd, {
      method: "post",
      action: `/admin/import-stock-movements/${batchId}`,
    });
  }

  function handleUnitShortcut(unit: string) {
    const normalized = normalizeUnit(unit);
    if (!normalized) return;
    if (!availableMovementUnits.includes(normalized)) return;
    setMovementUnitDraft(normalized);
    const fd = buildBatchEditLineFormData({
      batchId,
      line,
      movementUnit: normalized,
      qtyEntry: qtyEntryDraft,
      costTotalAmount: costTotalAmountDraft,
      manualConversionFactor: manualConversionFactorDraft,
      mappedItemId: line.mappedItemId || "",
    });
    hasSubmittedRef.current = true;
    fetcher.submit(fd, {
      method: "post",
      action: `/admin/import-stock-movements/${batchId}`,
    });
  }

  function handleCancel() {
    setMovementUnitDraft(
      String(line.movementUnit || line.unitEntry || "").toUpperCase()
    );
    setQtyEntryDraft(Number(line.qtyEntry ?? 0));
    setCostTotalAmountDraft(Number(line.costTotalAmount ?? 0));
    setManualConversionFactorDraft(String(line.manualConversionFactor ?? ""));
    onStopEditing();
  }

  const hint = itemCostHints[line.mappedItemId] ?? null;
  const discrepancy = hasCostDiscrepancy(line, itemCostHints);
  const displayConvertedCost = isEditing
    ? conversionPreview?.convertedCostAmount ?? null
    : line.convertedCostAmount;
  const editDisplayCostAmount =
    conversionPreview?.convertedCostAmount ?? derivedCostAmount;
  const editDiscrepancy = hasCostAmountDiscrepancy(editDisplayCostAmount, hint);
  const displayDiscrepancy = isEditing ? editDiscrepancy : discrepancy;
  const canFullEdit =
    !!line.mappedItemId &&
    ![
      "pending_mapping",
      "pending_supplier",
      "skipped_duplicate",
      "ignored",
    ].includes(line.status);
  const requiresCostApproval = line.status === "pending_cost_review";
  const consolidatedOccurrenceCount = Number(
    line.metadata?.consolidation?.occurrenceCount || 1
  );

  const isReady = line.status === "ready";
  const isImported = line.status === "imported";
  const isOk = isReady || isImported;
  const isError = line.status === "error" || line.status === "invalid";
  const isPending = [
    "pending_mapping",
    "pending_supplier",
    "pending_conversion",
    "pending_cost_review",
  ].includes(line.status);
  const isDuplicate = line.status === "skipped_duplicate";

  const borderClass = isError
    ? "border-red-200"
    : isPending
    ? "border-amber-200"
    : isDuplicate
    ? "border-amber-200"
    : isImported
    ? "border-blue-200"
    : isReady
    ? "border-emerald-200"
    : "border-slate-200";
  const headerClass = isError
    ? "border-red-100 bg-red-50/40"
    : isPending
    ? "border-amber-100 bg-amber-50/30"
    : isDuplicate
    ? "border-amber-100 bg-amber-50/30"
    : isImported
    ? "border-blue-100 bg-blue-50/40"
    : isReady
    ? "border-emerald-100 bg-emerald-50/40"
    : "border-slate-200 bg-slate-50";
  const iconBgClass = isError
    ? "bg-red-100"
    : isPending
    ? "bg-amber-50"
    : isDuplicate
    ? "bg-amber-50"
    : isImported
    ? "bg-blue-100"
    : isReady
    ? "bg-emerald-100"
    : "bg-slate-100";

  return (
    <>
      <Dialog open={noteDetailsOpen} onOpenChange={setNoteDetailsOpen}>
        <DialogContent
          className={cn(
            "rounded-2xl",
            mobile ? "max-w-[calc(100vw-1rem)]" : "max-w-2xl"
          )}
        >
          <DialogHeader>
            <DialogTitle>Dados da nota (XML)</DialogTitle>
          </DialogHeader>
          <div className="grid gap-3 text-sm">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-widest text-slate-400">
                Produto no XML
              </div>
              <div className="font-semibold text-slate-900">
                {line.ingredientName || "-"}
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-widest text-slate-400">
                  Documento
                </div>
                <div className="text-slate-700">
                  {formatDocumentLabel(line.invoiceNumber)}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-widest text-slate-400">
                  Data de entrada
                </div>
                <div className="text-slate-700">
                  {formatDate(line.movementAt)}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-widest text-slate-400">
                  Fornecedor
                </div>
                <div className="text-slate-700">{line.supplierName || "-"}</div>
              </div>
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-widest text-slate-400">
                  CNPJ
                </div>
                <div className="text-slate-700">{line.supplierCnpj || "-"}</div>
              </div>
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-widest text-slate-400">
                  Preço entrada
                </div>
                <div className="text-slate-700">
                  {line.costAmount != null ? formatMoney(line.costAmount) : "-"}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-widest text-slate-400">
                  Quantidade entrada
                </div>
                <div className="text-slate-700">
                  {line.qtyEntry != null
                    ? `${line.qtyEntry} ${line.unitEntry || ""}`
                    : "-"}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-widest text-slate-400">
                  Custo total
                </div>
                <div className="text-slate-700">
                  {line.costTotalAmount != null
                    ? formatMoney(line.costTotalAmount)
                    : "-"}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-widest text-slate-400">
                  Reconciliação
                </div>
                <div className="text-slate-700">
                  {supplierReconciliationLabel(line)}
                </div>
              </div>
            </div>
            {line.motivo ? (
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-widest text-slate-400">
                  Origem
                </div>
                <div className="text-slate-700">{line.motivo}</div>
              </div>
            ) : null}
            {line.observation ? (
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-widest text-slate-400">
                  Observação
                </div>
                <div className="text-slate-700">{line.observation}</div>
              </div>
            ) : null}
          </div>
        </DialogContent>
      </Dialog>

      <div
        className={cn(
          "overflow-hidden border bg-white",
          mobile ? "rounded-lg" : "rounded-xl",
          borderClass
        )}
      >
        {/* Seção da nota (XML) */}
        <div
          className={cn(
            "grid gap-3 border-b px-4 py-3 lg:grid-cols-[minmax(360px,1fr)_minmax(300px,360px)_190px]",
            mobile && "px-3 py-3",
            headerClass
          )}
        >
          <div className="flex min-w-0 items-start gap-3">
            <div
              className={cn(
                "mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg",
                iconBgClass
              )}
            >
              {isImported ? (
                <CheckCircle2 className="h-4 w-4 text-blue-500" />
              ) : isReady ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
              ) : isError ? (
                <AlertTriangle className="h-4 w-4 text-red-500" />
              ) : isPending ? (
                <AlertTriangle className="h-4 w-4 text-amber-500" />
              ) : (
                <FileText className="h-4 w-4 text-slate-400" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <button
                type="button"
                onClick={() => setNoteDetailsOpen(true)}
                className="mb-0.5 text-left text-[10px] font-semibold uppercase tracking-widest text-slate-400 transition hover:text-slate-700 hover:underline hover:underline-offset-2"
              >
                Dados da nota (XML)
              </button>
              <a
                href={`https://www.google.com/search?tbm=isch&q=${encodeURIComponent(
                  String(line.ingredientName || "").trim()
                )}`}
                target="_blank"
                rel="noreferrer"
                className="block truncate text-sm font-semibold text-slate-900 hover:underline hover:underline-offset-2"
              >
                {line.ingredientName || "-"}
              </a>
              <div className="mt-0.5 text-xs text-slate-500">
                {line.costAmount != null
                  ? `Preço entrada: ${formatMoney(line.costAmount)}`
                  : "Preço entrada: -"}
                {" • "}
                {line.qtyEntry != null
                  ? `Quantidade entrada: ${line.qtyEntry} ${
                      line.unitEntry || ""
                    }`
                  : "Quantidade entrada: -"}
              </div>
              {consolidatedOccurrenceCount > 1 ? (
                <Badge
                  variant="outline"
                  className="mt-1.5 border-blue-200 bg-blue-50 text-[10px] text-blue-700"
                >
                  {consolidatedOccurrenceCount} linhas somadas
                </Badge>
              ) : null}
            </div>
          </div>

          <ItemUnitsHeaderSummary
            item={selectedItem}
            linkedUnits={itemUnitOptionsByItemId[line.mappedItemId || ""] || []}
            selectedUnit={
              movementUnitDraft || line.movementUnit || line.unitEntry
            }
            isSaving={isSaving}
            onUnitClick={line.mappedItemId ? handleUnitShortcut : undefined}
          />

          <div className="flex shrink-0 flex-col items-start gap-1.5 self-center lg:items-end">
            <CardHeaderStatus status={line.status} />
          </div>
        </div>

        {/* Seção do sistema / movimento */}
        <div
          className={cn(
            "flex items-start gap-3 px-5 py-4",
            mobile ? "flex-col overflow-visible px-3 py-3" : "overflow-x-auto"
          )}
        >
          <div
            className={cn(
              "flex min-w-0 flex-1 items-start gap-3",
              mobile && "w-full flex-col"
            )}
          >
            {/* ── IGNORADO ── */}
            {line.status === "ignored" ? (
              <div className="text-sm text-slate-400">
                Linha ignorada manualmente.
              </div>
            ) : /* ── FORNECEDOR PENDENTE ── */
            line.status === "pending_supplier" ? (
              <div className="min-w-0 flex-1">
                <div className="mb-1 text-[10px] font-black uppercase tracking-widest text-amber-600">
                  Fornecedor não vinculado
                </div>
                <div className="text-sm text-slate-500">
                  Concilie o fornecedor para continuar a importação.
                </div>
              </div>
            ) : /* ── DUPLICADO ── */
            line.status === "skipped_duplicate" ? (
              <div className="w-80 shrink-0">
                <div className="mb-1.5 text-[10px] font-black uppercase tracking-widest text-amber-600">
                  Vínculo local
                </div>
                <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
                  <span className="flex-1 truncate text-sm font-semibold text-slate-600">
                    {line.mappedItemName || "-"}
                  </span>
                </div>
              </div>
            ) : /* ── PENDENTE MAPEAMENTO / INVÁLIDO sem item / ERRO sem item ── */
            line.status === "pending_mapping" ||
              (line.status === "invalid" && !line.mappedItemId) ||
              (line.status === "error" && !line.mappedItemId) ? (
              <>
                <div
                  className={cn(
                    "flex-1",
                    mobile ? "w-full min-w-0" : "min-w-[280px]"
                  )}
                >
                  <div className="mb-1.5 text-[10px] font-black uppercase tracking-widest text-red-500">
                    Produto não vinculado
                  </div>
                  <ItemSystemMapperCell
                    line={line}
                    items={items}
                    batchId={batchId}
                    unitOptions={unitOptions}
                    itemUnitOptionsByItemId={itemUnitOptionsByItemId}
                    categories={categories}
                    costHint={hint}
                    mobile={mobile}
                    onItemSelected={onStartEditing}
                  />
                </div>
                <div
                  className={cn(
                    "shrink-0 opacity-40 grayscale",
                    mobile ? "w-full" : "w-20"
                  )}
                >
                  <div className="mb-1.5 text-[10px] font-black uppercase tracking-widest text-slate-400">
                    UM
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-semibold text-slate-600">
                    {line.unitEntry || "-"}
                  </div>
                </div>
                <div
                  className={cn(
                    "shrink-0 opacity-40 grayscale",
                    mobile ? "w-full" : "w-24"
                  )}
                >
                  <div className="mb-1.5 text-[10px] font-black uppercase tracking-widest text-slate-400">
                    Qtd entrada
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-semibold tabular-nums text-slate-600">
                    {line.qtyEntry ?? "-"}
                  </div>
                </div>
              </>
            ) : (
              /* ── READY / IMPORTED / PENDING_COST_REVIEW / INVALID+item / ERROR+item / PENDING_CONVERSION ── */
              <>
                <div
                  className={cn(
                    "flex-1",
                    mobile ? "w-full min-w-0" : "min-w-[220px]"
                  )}
                >
                  <div className="mb-1.5 text-[10px] font-black uppercase tracking-widest text-slate-400">
                    Vincular produto
                  </div>
                  <ItemSystemMapperCell
                    line={line}
                    items={items}
                    batchId={batchId}
                    unitOptions={unitOptions}
                    itemUnitOptionsByItemId={itemUnitOptionsByItemId}
                    categories={categories}
                    costHint={hint}
                    showCostHint={false}
                    showUnitShortcuts={false}
                    mobile={mobile}
                    onItemSelected={onStartEditing}
                  />
                  {!isEditing &&
                  (line.status === "invalid" || line.status === "error") &&
                  line.errorMessage ? (
                    <div className="mt-1 text-[11px] font-medium text-red-500">
                      {line.errorMessage}
                    </div>
                  ) : null}
                </div>

                {/* UM */}
                <div className={cn("shrink-0", mobile ? "w-full" : "w-20")}>
                  <div className="mb-1.5 text-[10px] font-black uppercase tracking-widest text-slate-400">
                    UM
                  </div>
                  {isEditing ? (
                    <>
                      <Select
                        value={movementUnitDraft || "__EMPTY__"}
                        onValueChange={(v) =>
                          setMovementUnitDraft(v === "__EMPTY__" ? "" : v)
                        }
                      >
                        <SelectTrigger
                          className={cn(
                            "bg-white",
                            mobile ? "h-12 rounded-xl text-base" : "h-9 text-xs"
                          )}
                        >
                          <SelectValue placeholder="UM" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__EMPTY__">Sel.</SelectItem>
                          {availableMovementUnits.map((unit) => (
                            <SelectItem key={unit} value={unit}>
                              {unit}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {lastEntryMovementUnit &&
                      !selectedItemUnitRows.some(
                        (row) => row.unit === lastEntryMovementUnit
                      ) ? (
                        <button
                          type="button"
                          disabled={isSaving}
                          onClick={() =>
                            handleUnitShortcut(lastEntryMovementUnit)
                          }
                          className={cn(
                            "mt-1 text-[11px] font-medium text-slate-600 underline underline-offset-2 transition hover:text-slate-900",
                            mobile &&
                              "inline-flex h-9 w-full items-center justify-center rounded-lg border border-slate-200 bg-white px-2 font-semibold no-underline shadow-sm hover:bg-slate-50",
                            isSaving && "cursor-wait opacity-60"
                          )}
                          title={`Usar a última UM de entrada: ${lastEntryMovementUnit}`}
                        >
                          Última UM usada: {lastEntryMovementUnit}
                        </button>
                      ) : null}
                    </>
                  ) : (
                    <div
                      className={cn(
                        "cursor-pointer rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm font-semibold text-slate-700",
                        mobile ? "py-3" : "py-2"
                      )}
                      onClick={() => canFullEdit && onStartEditing()}
                    >
                      {line.movementUnit || line.unitEntry || "-"}
                    </div>
                  )}
                  {selectedItemUnitRows.length > 0 ? (
                    <div className="mt-1 grid grid-cols-2 gap-1">
                      {selectedItemUnitRows.map((row) => (
                        <button
                          key={row.unit}
                          type="button"
                          disabled={isSaving}
                          onClick={() => handleUnitShortcut(row.unit)}
                          className={cn(
                            "flex h-6 min-w-0 items-center justify-center truncate rounded-md border border-slate-200 bg-white px-1 text-[10px] font-semibold text-slate-600 transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900",
                            movementUnitDraft === row.unit &&
                              "border-emerald-300 bg-emerald-50 text-emerald-700",
                            isSaving && "cursor-wait opacity-60"
                          )}
                          title={`Vincular UM ${row.unit} ao movimento`}
                        >
                          {row.unit}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>

                {/* Demanda */}
                <div className={cn("shrink-0", mobile ? "w-full" : "w-24")}>
                  <div className="mb-1.5 text-[10px] font-black uppercase tracking-widest text-slate-400">
                    Quantitade
                  </div>
                  {isEditing ? (
                    <DecimalInput
                      name="qtyEntry"
                      defaultValue={qtyEntryDraft}
                      onValueChange={setQtyEntryDraft}
                      fractionDigits={3}
                      className={cn(
                        "w-full bg-white text-sm",
                        mobile ? "h-11 rounded-xl" : "h-9"
                      )}
                    />
                  ) : (
                    <div
                      className={cn(
                        "cursor-pointer rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm font-semibold tabular-nums text-slate-700",
                        mobile ? "py-3" : "py-2"
                      )}
                      onClick={() => canFullEdit && onStartEditing()}
                    >
                      {line.qtyConsumption ?? line.qtyEntry ?? "-"}
                    </div>
                  )}
                </div>

                {/* Custo total */}
                <div className={cn("shrink-0", mobile ? "w-full" : "w-28")}>
                  <div className="mb-1.5 text-[10px] font-black uppercase tracking-widest text-slate-400">
                    Custo total
                  </div>
                  {isEditing ? (
                    <DecimalInput
                      name="costTotalAmount"
                      defaultValue={costTotalAmountDraft}
                      onValueChange={setCostTotalAmountDraft}
                      fractionDigits={2}
                      className={cn(
                        "w-full bg-white text-sm",
                        mobile ? "h-11 rounded-xl" : "h-9"
                      )}
                    />
                  ) : (
                    <div
                      className={cn(
                        "cursor-pointer rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm font-semibold tabular-nums text-slate-700",
                        mobile ? "py-3" : "py-2"
                      )}
                      onClick={() => canFullEdit && onStartEditing()}
                    >
                      {line.costTotalAmount != null
                        ? formatMoney(line.costTotalAmount)
                        : "-"}
                    </div>
                  )}
                </div>

                {/* Custo unit. calculado */}
                <div className={cn("shrink-0", mobile ? "w-full" : "w-28")}>
                  <div
                    className={cn(
                      "mb-1.5 flex items-center gap-1 text-[10px] font-black uppercase tracking-widest",
                      displayDiscrepancy ? "text-red-600" : "text-slate-400"
                    )}
                  >
                    {displayDiscrepancy ? (
                      <AlertTriangle className="h-3 w-3 shrink-0" />
                    ) : null}
                    <span>Custo unit.</span>
                  </div>
                  {isEditing ? (
                    <div
                      className={cn(
                        "rounded-lg border px-3 text-sm font-semibold tabular-nums",
                        mobile ? "py-3" : "py-2",
                        editDiscrepancy
                          ? "border-red-200 bg-red-50 text-red-600"
                          : editDisplayCostAmount != null
                          ? "border-slate-200 bg-slate-50 text-slate-700"
                          : "border-slate-200 bg-slate-50 text-slate-400"
                      )}
                    >
                      {editDisplayCostAmount != null
                        ? formatMoney(editDisplayCostAmount)
                        : "—"}
                      <CostHistoryHint
                        hint={hint}
                        discrepancy={editDiscrepancy}
                      />
                    </div>
                  ) : (
                    <div
                      className={cn(
                        "rounded-lg border px-3 text-sm font-semibold tabular-nums",
                        mobile ? "py-3" : "py-2",
                        discrepancy
                          ? "border-red-200 bg-red-50 text-red-600"
                          : "border-slate-200 bg-slate-50 text-slate-700"
                      )}
                    >
                      {displayConvertedCost != null
                        ? formatMoney(displayConvertedCost)
                        : "-"}
                      <CostHistoryHint hint={hint} discrepancy={discrepancy} />
                    </div>
                  )}
                </div>

                {showFactor ? (
                  <div className={cn("shrink-0", mobile ? "w-full" : "w-16")}>
                    <div className="mb-1.5 text-[10px] font-black uppercase tracking-widest text-slate-400">
                      Fator
                    </div>
                    {isEditing ? (
                      <Input
                        value={manualConversionFactorDraft}
                        onChange={(e) =>
                          setManualConversionFactorDraft(e.currentTarget.value)
                        }
                        placeholder="auto"
                        className={cn(
                          "bg-white text-xs",
                          mobile ? "h-11 rounded-xl text-sm" : "h-9"
                        )}
                      />
                    ) : (
                      <div
                        className={cn(
                          "cursor-pointer rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs text-slate-500",
                          mobile ? "py-3" : "py-2"
                        )}
                        onClick={() => canFullEdit && onStartEditing()}
                      >
                        {line.conversionFactorUsed
                          ? Number(line.conversionFactorUsed) === 1
                            ? "1:1"
                            : Number(line.conversionFactorUsed).toFixed(3)
                          : "-"}
                      </div>
                    )}
                  </div>
                ) : null}
              </>
            )}
          </div>

          {/* Botões */}
          <div
            className={cn(
              "flex shrink-0 items-start gap-1 pt-6",
              mobile && "w-full justify-end pt-1"
            )}
          >
            {line.status === "pending_mapping" ||
            (line.status === "invalid" && !line.mappedItemId) ||
            (line.status === "error" && !line.mappedItemId) ? (
              <p className="mr-1 max-w-[90px] text-right text-[11px] font-bold leading-snug text-red-500">
                Vínculo obrigatório para prosseguir.
              </p>
            ) : line.status === "skipped_duplicate" ? (
              <p className="mr-1 max-w-[110px] text-right text-[11px] font-bold leading-snug text-amber-600">
                Este item já aparece em outra linha desta nota.
              </p>
            ) : null}

            {isEditing ? (
              <>
                {requiresCostApproval ? (
                  <Button
                    type="button"
                    variant="outline"
                    className={cn(
                      "border-amber-300 bg-amber-50 px-3 text-xs font-bold text-amber-800 hover:bg-amber-100",
                      mobile ? "h-11 rounded-xl" : "h-9"
                    )}
                    onClick={() => handleSave({ approveCostReview: true })}
                    disabled={isSaving}
                  >
                    {isSaving ? (
                      <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Check className="mr-1.5 h-3.5 w-3.5" />
                    )}
                    Salvar e aprovar
                  </Button>
                ) : (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className={cn(
                          "border-emerald-300 hover:bg-emerald-50",
                          mobile ? "h-11 w-11 rounded-xl" : "h-9 w-9"
                        )}
                        onClick={() => handleSave()}
                        disabled={isSaving}
                      >
                        {isSaving ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        )}
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>Salvar ajustes</TooltipContent>
                  </Tooltip>
                )}
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className={cn(
                        mobile ? "h-11 w-11 rounded-xl" : "h-9 w-9"
                      )}
                      onClick={handleCancel}
                      disabled={isSaving}
                    >
                      <X className="h-3.5 w-3.5" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>Cancelar</TooltipContent>
                </Tooltip>
              </>
            ) : (
              <div className="flex gap-1">
                {canFullEdit && (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className={cn(
                          "text-slate-400 hover:text-slate-700",
                          mobile ? "h-11 w-11 rounded-xl" : "h-9 w-9"
                        )}
                        onClick={onStartEditing}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>Editar linha</TooltipContent>
                  </Tooltip>
                )}
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      asChild
                      variant="ghost"
                      size="icon"
                      className={cn(
                        "text-slate-400 hover:text-slate-700",
                        mobile ? "h-11 w-11 rounded-xl" : "h-9 w-9"
                      )}
                    >
                      <Link
                        to={`/admin/import-stock-movements/${batchId}/line/${
                          line.id
                        }?returnTo=${encodeURIComponent(
                          `${location.pathname}${location.search}`
                        )}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <Layers className="h-3.5 w-3.5" />
                      </Link>
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>Ver detalhe completo</TooltipContent>
                </Tooltip>
                <Form
                  method="post"
                  action={`/admin/import-stock-movements/${batchId}`}
                  preventScrollReset
                >
                  <input
                    type="hidden"
                    name="_action"
                    value={
                      line.status === "ignored"
                        ? "batch-unignore-line"
                        : "batch-ignore-line"
                    }
                  />
                  <input type="hidden" name="batchId" value={batchId} />
                  <input type="hidden" name="lineId" value={line.id} />
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        type="submit"
                        variant="ghost"
                        size="icon"
                        className={cn(
                          "text-slate-400 hover:text-slate-700",
                          mobile ? "h-11 w-11 rounded-xl" : "h-9 w-9"
                        )}
                      >
                        {line.status === "ignored" ? (
                          <Eye className="h-3.5 w-3.5" />
                        ) : (
                          <EyeOff className="h-3.5 w-3.5" />
                        )}
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>
                      {line.status === "ignored" ? "Reativar" : "Ignorar"}
                    </TooltipContent>
                  </Tooltip>
                </Form>
                {line.status === "error" ? (
                  <Form
                    method="post"
                    action={`/admin/import-stock-movements/${batchId}`}
                    preventScrollReset
                  >
                    <input
                      type="hidden"
                      name="_action"
                      value="batch-retry-line-error"
                    />
                    <input type="hidden" name="batchId" value={batchId} />
                    <input type="hidden" name="lineId" value={line.id} />
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          type="submit"
                          variant="ghost"
                          size="icon"
                          className={cn(
                            "text-slate-400 hover:text-slate-700",
                            mobile ? "h-11 w-11 rounded-xl" : "h-9 w-9"
                          )}
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>Retentar</TooltipContent>
                    </Tooltip>
                  </Form>
                ) : null}
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}

export type ImportStockLinesLayout = "flat" | "two-level" | "cards";
export type ImportStockLinesContext =
  AdminImportStockMovementsBatchOutletContext;

export function ImportStockLinesPanel({
  context,
  forcedStatus = null,
  layout = "cards",
  mobile = false,
}: {
  context: ImportStockLinesContext;
  forcedStatus?: string | null;
  layout?: ImportStockLinesLayout;
  mobile?: boolean;
}) {
  const {
    lines,
    items,
    selectedBatch,
    unitOptions,
    itemUnitOptionsByItemId,
    lastEntryMovementUnitByItemId = {},
    measurementConversions,
    itemCostHints,
    summary,
    isImportingBatch,
    categories,
  } = context;
  const { batchId } = useParams<{ batchId: string }>();
  const location = useLocation();
  const [activeEditingLineId, setActiveEditingLineId] = useState<string | null>(
    null
  );
  const [statusGuideOpen, setStatusGuideOpen] = useState(false);
  const [supplierFilter, setSupplierFilter] = useState("all");
  const [ingredientFilter, setIngredientFilter] = useState("");
  const [discrepancyOnly, setDiscrepancyOnly] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [showFactor, setShowFactor] = useState(false);

  const normalizedForcedStatus = String(forcedStatus || "").trim();
  const isPendingCombinedTab = normalizedForcedStatus === "pending";

  const availableSuppliers = useMemo(
    () =>
      Array.from(
        new Map(
          lines
            .filter((l) => l.supplierName)
            .map((l) => [String(l.supplierName), String(l.supplierName)])
        ).entries()
      )
        .map(([name]) => name)
        .sort((a, b) => a.localeCompare(b, "pt-BR")),
    [lines]
  );

  const filteredLines = useMemo(() => {
    return lines.filter((line) => {
      if (isPendingCombinedTab) {
        if (
          !["pending_mapping", "pending_conversion"].includes(
            String(line.status || "")
          )
        )
          return false;
      } else if (
        normalizedForcedStatus &&
        String(line.status || "") !== normalizedForcedStatus
      )
        return false;
      if (
        supplierFilter !== "all" &&
        String(line.supplierName || "") !== supplierFilter
      )
        return false;
      if (ingredientFilter.trim()) {
        const needle = ingredientFilter.trim().toLowerCase();
        if (
          !String(line.ingredientName || "")
            .toLowerCase()
            .includes(needle)
        )
          return false;
      }
      if (discrepancyOnly && !hasCostDiscrepancy(line, itemCostHints))
        return false;
      return true;
    });
  }, [
    lines,
    normalizedForcedStatus,
    supplierFilter,
    ingredientFilter,
    discrepancyOnly,
    itemCostHints,
  ]);

  const basePath = `/admin/import-stock-movements/${batchId}`;

  const pendingTotal =
    (summary?.pendingMapping || 0) +
    (summary?.pendingConversion || 0) +
    (summary?.pendingSupplier || 0) +
    (summary?.pendingCostReview || 0);
  const importDisabledReason = isImportingBatch
    ? "Importação em andamento..."
    : (summary?.readyToImport || 0) <= 0
    ? [
        (summary?.pendingMapping || 0) > 0 &&
          `${summary.pendingMapping} vínculo(s) pendente(s)`,
        (summary?.pendingConversion || 0) > 0 &&
          `${summary.pendingConversion} conversão(ões) pendente(s)`,
        (summary?.pendingSupplier || 0) > 0 &&
          `${summary.pendingSupplier} fornecedor(es) pendente(s)`,
        (summary?.pendingCostReview || 0) > 0 &&
          `${summary.pendingCostReview} revisão(ões) de custo`,
        (summary?.error || 0) > 0 && `${summary.error} erro(s)`,
      ]
        .filter(Boolean)
        .join(" • ") || "Nenhuma linha para importar"
    : null;

  return (
    <TooltipProvider>
      <div className={cn("bg-white pb-16", mobile && "bg-transparent pb-24")}>
        <Dialog open={statusGuideOpen} onOpenChange={setStatusGuideOpen}>
          <DialogContent className="max-w-4xl rounded-2xl">
            <DialogHeader>
              <DialogTitle>Status de linha e impacto na importação</DialogTitle>
            </DialogHeader>
            <div className="overflow-auto rounded-xl border border-slate-200">
              <Table>
                <TableHeader className="bg-slate-50/90">
                  <TableRow className="hover:bg-slate-50/90">
                    <TableHead className="px-3 py-2 text-xs">Status</TableHead>
                    <TableHead className="px-3 py-2 text-xs">
                      O que significa
                    </TableHead>
                    <TableHead className="px-3 py-2 text-xs">
                      Impacto na importação
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {LINE_STATUS_GUIDE.map((row) => (
                    <TableRow
                      key={row.status}
                      className="border-slate-100 align-top"
                    >
                      <TableCell className="px-3 py-3 text-xs">
                        <Badge
                          variant="outline"
                          className={statusBadgeClass(row.status)}
                        >
                          {row.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="px-3 py-3 text-xs text-slate-700">
                        {row.meaning}
                      </TableCell>
                      <TableCell className="px-3 py-3 text-xs text-slate-700">
                        {row.impact}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </DialogContent>
        </Dialog>

        <div className="relative z-10">
          <div
            className={cn(
              "flex items-center justify-between gap-2 pb-3",
              mobile && "items-start"
            )}
          >
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <h3
                  className={cn(
                    "text-sm font-semibold uppercase tracking-wide text-slate-500",
                    mobile && "text-xs"
                  )}
                >
                  {normalizedForcedStatus
                    ? `Linhas com status ${normalizedForcedStatus}`
                    : "Linhas do lote"}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowFilters((v) => !v)}
                  title={showFilters ? "Esconder filtros" : "Mostrar filtros"}
                  className={cn(
                    "inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-slate-400 transition hover:bg-slate-100 hover:text-slate-600",
                    mobile &&
                      "h-9 rounded-lg border border-slate-200 bg-white px-2 text-xs font-medium text-slate-600"
                  )}
                >
                  {showFilters ? (
                    <EyeOff className="h-3.5 w-3.5" />
                  ) : (
                    <Eye className="h-3.5 w-3.5" />
                  )}
                  Filtros
                </button>
              </div>
              {normalizedForcedStatus ? (
                <div className="text-xs text-slate-500">
                  Filtro por status aplicado via navegação da página.
                </div>
              ) : null}
            </div>
            <div
              className={cn(
                "flex items-center gap-3",
                mobile && "flex-col items-end gap-2"
              )}
            >
              <div className="text-xs text-slate-500">
                {filteredLines.length} de {lines.length} linha(s)
              </div>
              <label
                className={cn(
                  "flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-100 has-[:checked]:border-slate-300 has-[:checked]:bg-white has-[:checked]:text-slate-900",
                  mobile && "h-9 bg-white px-3"
                )}
              >
                <input
                  type="checkbox"
                  className="sr-only"
                  checked={showFactor}
                  onChange={(e) => setShowFactor(e.target.checked)}
                />
                {showFactor ? (
                  <Eye className="h-3.5 w-3.5" />
                ) : (
                  <EyeOff className="h-3.5 w-3.5" />
                )}
                Fator
              </label>
              <div
                className={cn(
                  "flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5",
                  mobile && "hidden"
                )}
              >
                <Link
                  to={`${basePath}/flat`}
                  title="Visualização simples"
                  className={cn(
                    "flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition",
                    layout === "flat"
                      ? "bg-white text-slate-900 shadow-sm"
                      : "text-slate-500 hover:text-slate-700"
                  )}
                >
                  <AlignJustify className="h-3.5 w-3.5" />
                  Simples
                </Link>
                <Link
                  to={`${basePath}/two-level`}
                  title="Visualização comparativa (arquivo vs movimento)"
                  className={cn(
                    "flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition",
                    layout === "two-level"
                      ? "bg-white text-slate-900 shadow-sm"
                      : "text-slate-500 hover:text-slate-700"
                  )}
                >
                  <Layers className="h-3.5 w-3.5" />
                  Comparativo
                </Link>
                <Link
                  to={`${basePath}/cards`}
                  title="Visualização em cards (nota + sistema)"
                  className={cn(
                    "flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition",
                    layout === "cards"
                      ? "bg-white text-slate-900 shadow-sm"
                      : "text-slate-500 hover:text-slate-700"
                  )}
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                  Cards
                </Link>
              </div>
            </div>
          </div>

          {showFilters && (
            <div
              className={cn(
                "flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-slate-200 pt-3",
                mobile && "rounded-lg border border-slate-200 bg-white p-3"
              )}
            >
              <div className="flex flex-col gap-1">
                <span className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
                  Ingrediente
                </span>
                <Input
                  placeholder="Buscar..."
                  value={ingredientFilter}
                  onChange={(e) => setIngredientFilter(e.target.value)}
                  className="h-8 w-44 text-xs"
                />
              </div>

              <div className="flex flex-col gap-1">
                <span className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
                  Fornecedor
                </span>
                <Select
                  value={supplierFilter}
                  onValueChange={setSupplierFilter}
                >
                  <SelectTrigger className="h-8 w-52 text-xs">
                    <SelectValue placeholder="Todos" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todos</SelectItem>
                    {availableSuppliers.map((name) => (
                      <SelectItem key={name} value={name}>
                        {name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-1">
                  <span className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
                    Status
                  </span>
                  <button
                    type="button"
                    onClick={() => setStatusGuideOpen(true)}
                    className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-slate-200 text-[10px] font-semibold text-slate-600 transition hover:bg-slate-300"
                    aria-label="Explicar status de linha"
                    title="Explicar status de linha"
                  >
                    ?
                  </button>
                </div>
                <Badge
                  variant="outline"
                  className={cn(
                    "w-fit rounded-full px-2.5 py-1 text-xs font-medium",
                    normalizedForcedStatus
                      ? statusBadgeClass(normalizedForcedStatus)
                      : "border-slate-200 bg-white text-slate-700"
                  )}
                >
                  {normalizedForcedStatus || "Todos"}
                </Badge>
              </div>

              <div className="flex flex-col gap-1">
                <span className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
                  Custo
                </span>
                <label className="flex cursor-pointer items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-100 has-[:checked]:border-red-400 has-[:checked]:bg-red-50 has-[:checked]:text-red-700">
                  <input
                    type="checkbox"
                    className="sr-only"
                    checked={discrepancyOnly}
                    onChange={(e) => setDiscrepancyOnly(e.target.checked)}
                  />
                  Só discrepâncias
                </label>
              </div>
            </div>
          )}
        </div>

        {layout === "cards" ? (
          <div className={cn("mt-3 grid gap-3", mobile && "gap-4")}>
            {filteredLines.length === 0 ? (
              <div className="rounded-lg border border-slate-200 px-3 py-8 text-center text-sm text-slate-500">
                Nenhuma linha encontrada para os filtros atuais.
              </div>
            ) : (
              filteredLines.map((line) => (
                <LineCard
                  key={line.id}
                  line={line}
                  items={items}
                  itemCostHints={itemCostHints}
                  batchId={selectedBatch.id}
                  unitOptions={unitOptions}
                  categories={categories}
                  itemUnitOptionsByItemId={itemUnitOptionsByItemId}
                  lastEntryMovementUnitByItemId={lastEntryMovementUnitByItemId}
                  measurementConversions={measurementConversions}
                  location={location}
                  isEditing={activeEditingLineId === line.id}
                  showFactor={showFactor}
                  mobile={mobile}
                  onStartEditing={() => setActiveEditingLineId(line.id)}
                  onStopEditing={() => setActiveEditingLineId(null)}
                />
              ))
            )}
          </div>
        ) : (
          <div className="mt-3 overflow-auto rounded-lg">
            <Table>
              <TableHeader className="bg-slate-50/90">
                <TableRow className="hover:bg-slate-50/90">
                  <TableHead className="px-3 py-2 text-xs">Linha</TableHead>
                  {layout === "two-level" && (
                    <TableHead className="px-3 py-2 text-xs">Tipo</TableHead>
                  )}
                  {layout === "flat" ? (
                    <>
                      <TableHead className="px-3 py-2 text-xs">
                        Data/Doc.
                      </TableHead>
                      <TableHead className="px-3 py-2 text-xs">
                        Fornecedor
                      </TableHead>
                      <TableHead className="px-3 py-2 text-xs">
                        Ingrediente
                      </TableHead>
                      <TableHead className="px-3 py-2 text-xs">Mov.</TableHead>
                      <TableHead className="px-3 py-2 text-xs">Custo</TableHead>
                      <TableHead className="w-64 px-3 py-2 text-xs">
                        Item do sistema
                      </TableHead>
                      <TableHead className="px-3 py-2 text-xs">
                        Conversão
                      </TableHead>
                    </>
                  ) : (
                    <>
                      <TableHead className="min-w-[260px] px-3 py-2 text-xs">
                        Produto
                      </TableHead>
                      <TableHead className="px-3 py-2 text-xs">UM</TableHead>
                      <TableHead className="px-3 py-2 text-right text-xs">
                        Quantitade
                      </TableHead>
                      <TableHead className="px-3 py-2 text-right text-xs">
                        Custo unit.
                      </TableHead>
                      <TableHead className="px-3 py-2 text-right text-xs">
                        Custo total
                      </TableHead>
                      {showFactor ? (
                        <TableHead className="px-3 py-2 text-xs">
                          Fator / Conversão
                        </TableHead>
                      ) : null}
                    </>
                  )}
                  <TableHead className="px-3 py-2 text-xs">Status</TableHead>
                  <TableHead className="w-20 px-3 py-2 text-xs">
                    Ações
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredLines.length === 0 ? (
                  <TableRow className="border-slate-100">
                    <TableCell
                      colSpan={10}
                      className="px-3 py-8 text-center text-sm text-slate-500"
                    >
                      Nenhuma linha encontrada para os filtros atuais.
                    </TableCell>
                  </TableRow>
                ) : layout === "flat" ? (
                  filteredLines.map((line) => {
                    const discrepancy = hasCostDiscrepancy(line, itemCostHints);
                    const hint = itemCostHints[line.mappedItemId] ?? null;
                    return (
                      <TableRow
                        key={line.id}
                        className="border-slate-100 align-top"
                      >
                        <TableCell className="px-3 py-2 text-xs text-slate-600">
                          {line.rowNumber}
                        </TableCell>
                        <TableCell className="px-3 py-2 text-xs text-slate-700">
                          <div>{formatDate(line.movementAt)}</div>
                          <div className="text-slate-500">
                            Doc. {formatDocumentLabel(line.invoiceNumber)}
                          </div>
                        </TableCell>
                        <TableCell className="px-3 py-2 text-xs text-slate-700">
                          <div className="font-medium text-slate-900">
                            {line.supplierName || "-"}
                          </div>
                          <div className="text-slate-500">
                            {line.supplierCnpj || "sem CNPJ"} •{" "}
                            {supplierReconciliationLabel(line)}
                          </div>
                          {line.supplierReconciliationSource ||
                          line.supplierMatchSource ? (
                            <div className="text-slate-400">
                              {line.supplierReconciliationSource ||
                                line.supplierMatchSource}
                            </div>
                          ) : null}
                        </TableCell>
                        <TableCell className="px-3 py-2 text-xs">
                          <a
                            href={`https://www.google.com/search?tbm=isch&q=${encodeURIComponent(
                              String(line.ingredientName || "").trim()
                            )}`}
                            target="_blank"
                            rel="noreferrer"
                            className="font-medium text-slate-900 hover:text-slate-700 hover:underline hover:underline-offset-2"
                          >
                            {line.ingredientName}
                          </a>
                          <div className="text-slate-500">
                            {line.motivo || "-"}
                          </div>
                        </TableCell>
                        <TableCell className="px-3 py-2 text-xs text-slate-700">
                          <div>
                            {line.qtyEntry ?? "-"} {line.unitEntry || ""}
                          </div>
                          <div className="text-slate-500">
                            cons: {line.qtyConsumption ?? "-"}{" "}
                            {line.unitConsumption || ""}
                          </div>
                        </TableCell>
                        <TableCell className="px-3 py-2 text-xs text-slate-700">
                          <div>
                            {formatMoney(line.costAmount)} /{" "}
                            {line.movementUnit || "-"}
                          </div>
                          <div className="text-slate-500">
                            total: {formatMoney(line.costTotalAmount)}
                          </div>
                        </TableCell>
                        <TableCell className="w-64 px-3 py-2 text-xs text-slate-700">
                          {line.status === "ignored" ? (
                            <span className="text-slate-400">ignorada</span>
                          ) : (
                            <ItemSystemMapperCell
                              line={line}
                              items={items}
                              batchId={selectedBatch.id}
                              unitOptions={unitOptions}
                              itemUnitOptionsByItemId={itemUnitOptionsByItemId}
                              categories={categories}
                              costHint={hint}
                              showCostHint={false}
                            />
                          )}
                        </TableCell>
                        <TableCell className="px-3 py-2 text-xs text-slate-700">
                          {line.status === "ignored" ? (
                            <span className="text-slate-400">ignorada</span>
                          ) : line.status === "pending_conversion" ? (
                            <PendingConversionForm
                              batchId={selectedBatch.id}
                              line={line}
                            />
                          ) : (
                            <>
                              <div>
                                {line.convertedCostAmount != null
                                  ? `${formatMoney(
                                      line.convertedCostAmount
                                    )} / ${line.targetUnit || "-"}`
                                  : "-"}
                              </div>
                              <div className="text-slate-500">
                                {line.conversionSource || "-"}
                                {showFactor && line.conversionFactorUsed
                                  ? ` • fator ${Number(
                                      line.conversionFactorUsed
                                    ).toFixed(6)}`
                                  : ""}
                              </div>
                              <CostHistoryHint
                                hint={hint}
                                discrepancy={discrepancy}
                              />
                            </>
                          )}
                        </TableCell>
                        <TableCell className="px-3 py-2 text-xs">
                          <LineStatusBadge line={line} />
                          {line.errorMessage ? (
                            <div className="mt-1 max-w-[180px] text-[11px] text-red-700">
                              {line.errorMessage}
                            </div>
                          ) : null}
                        </TableCell>
                        <TableCell className="w-20 px-2 py-2">
                          <div className="flex flex-col items-center gap-1">
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Button
                                  asChild
                                  variant="outline"
                                  size="icon"
                                  className="h-7 w-7"
                                >
                                  <Link
                                    to={`/admin/import-stock-movements/${
                                      selectedBatch.id
                                    }/line/${
                                      line.id
                                    }?returnTo=${encodeURIComponent(
                                      `${location.pathname}${location.search}`
                                    )}`}
                                    target="_blank"
                                    rel="noreferrer"
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                  </Link>
                                </Button>
                              </TooltipTrigger>
                              <TooltipContent>Editar linha</TooltipContent>
                            </Tooltip>
                            <Form
                              method="post"
                              action={`/admin/import-stock-movements/${selectedBatch.id}`}
                              preventScrollReset
                            >
                              <input
                                type="hidden"
                                name="_action"
                                value={
                                  line.status === "ignored"
                                    ? "batch-unignore-line"
                                    : "batch-ignore-line"
                                }
                              />
                              <input
                                type="hidden"
                                name="batchId"
                                value={selectedBatch.id}
                              />
                              <input
                                type="hidden"
                                name="lineId"
                                value={line.id}
                              />
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <Button
                                    type="submit"
                                    variant="outline"
                                    size="icon"
                                    className="h-7 w-7"
                                  >
                                    {line.status === "ignored" ? (
                                      <Eye className="h-3.5 w-3.5" />
                                    ) : (
                                      <EyeOff className="h-3.5 w-3.5" />
                                    )}
                                  </Button>
                                </TooltipTrigger>
                                <TooltipContent>
                                  {line.status === "ignored"
                                    ? "Reativar"
                                    : "Ignorar"}
                                </TooltipContent>
                              </Tooltip>
                            </Form>
                            {line.status === "error" ? (
                              <Form
                                method="post"
                                action={`/admin/import-stock-movements/${selectedBatch.id}`}
                                preventScrollReset
                              >
                                <input
                                  type="hidden"
                                  name="_action"
                                  value="batch-retry-line-error"
                                />
                                <input
                                  type="hidden"
                                  name="batchId"
                                  value={selectedBatch.id}
                                />
                                <input
                                  type="hidden"
                                  name="lineId"
                                  value={line.id}
                                />
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <Button
                                      type="submit"
                                      variant="outline"
                                      size="icon"
                                      className="h-7 w-7"
                                    >
                                      <RotateCcw className="h-3.5 w-3.5" />
                                    </Button>
                                  </TooltipTrigger>
                                  <TooltipContent>Retentar</TooltipContent>
                                </Tooltip>
                              </Form>
                            ) : null}
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })
                ) : (
                  /* ── Modo Comparativo (two-level) ── */
                  filteredLines.map((line) => (
                    <EditableTwoLevelRow
                      key={line.id}
                      line={line}
                      items={items}
                      itemCostHints={itemCostHints}
                      selectedBatchId={selectedBatch.id}
                      unitOptions={unitOptions}
                      categories={categories}
                      itemUnitOptionsByItemId={itemUnitOptionsByItemId}
                      measurementConversions={measurementConversions}
                      location={location}
                      isEditing={activeEditingLineId === line.id}
                      showFactor={showFactor}
                      onStartEditing={() => setActiveEditingLineId(line.id)}
                      onStopEditing={() => setActiveEditingLineId(null)}
                    />
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        )}
      </div>

      {/* Fixed bottom bar — rendered via portal so SidebarProvider transforms don't break position:fixed */}
      {typeof document !== "undefined" &&
        createPortal(
          <div className="fixed bottom-0 left-0 right-0 z-50 border-t border-slate-300 bg-slate-100">
            <div
              className={cn(
                "mx-auto flex max-w-screen-2xl items-center justify-between gap-4 px-4 py-3",
                mobile &&
                  "w-full max-w-none flex-col items-stretch gap-2 px-2 py-2"
              )}
            >
              {/* Left: layout tabs — hidden from bar, kept for reference */}
              <div className="hidden items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                <Link
                  to={`${basePath}/flat`}
                  className={cn(
                    "flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition",
                    layout === "flat"
                      ? "bg-white text-slate-900 shadow-sm"
                      : "text-slate-500 hover:text-slate-700"
                  )}
                >
                  <AlignJustify className="h-3.5 w-3.5" />
                  Simples
                </Link>
                <Link
                  to={`${basePath}/two-level`}
                  className={cn(
                    "flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition",
                    layout === "two-level"
                      ? "bg-white text-slate-900 shadow-sm"
                      : "text-slate-500 hover:text-slate-700"
                  )}
                >
                  <Layers className="h-3.5 w-3.5" />
                  Comparativo
                </Link>
                <Link
                  to={`${basePath}/cards`}
                  className={cn(
                    "flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition",
                    layout === "cards"
                      ? "bg-white text-slate-900 shadow-sm"
                      : "text-slate-500 hover:text-slate-700"
                  )}
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                  Cards
                </Link>
              </div>

              {/* Center: minimal stats */}
              <div
                className={cn(
                  "flex items-center gap-2 text-xs",
                  mobile && "overflow-x-auto pb-1"
                )}
              >
                {(summary?.readyToImport || 0) > 0 && (
                  <span className="flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-medium text-emerald-700">
                    <CheckCircle2 className="h-3 w-3" />
                    {summary.readyToImport} pronta(s)
                  </span>
                )}
                {(summary?.pendingMapping || 0) > 0 && (
                  <span className="flex items-center gap-1 rounded-full border border-amber-300 bg-amber-100 px-2.5 py-1 font-semibold text-amber-800">
                    <AlertTriangle className="h-3 w-3" />
                    {summary.pendingMapping} s/ vínculo
                  </span>
                )}
                {(summary?.pendingConversion || 0) > 0 && (
                  <span className="flex items-center gap-1 rounded-full border border-amber-300 bg-amber-100 px-2.5 py-1 font-semibold text-amber-800">
                    <AlertTriangle className="h-3 w-3" />
                    {summary.pendingConversion} s/ conversão
                  </span>
                )}
                {(summary?.pendingSupplier || 0) > 0 && (
                  <span className="flex items-center gap-1 rounded-full border border-amber-300 bg-amber-100 px-2.5 py-1 font-semibold text-amber-800">
                    <AlertTriangle className="h-3 w-3" />
                    {summary.pendingSupplier} s/ fornecedor
                  </span>
                )}
                {(summary?.pendingCostReview || 0) > 0 && (
                  <span className="flex items-center gap-1 rounded-full border border-amber-300 bg-amber-100 px-2.5 py-1 font-semibold text-amber-800">
                    <AlertTriangle className="h-3 w-3" />
                    {summary.pendingCostReview} rev. custo
                  </span>
                )}
                {(summary?.error || 0) > 0 && (
                  <span className="flex items-center gap-1 rounded-full border border-red-200 bg-red-50 px-2.5 py-1 font-medium text-red-700">
                    <AlertTriangle className="h-3 w-3" />
                    {summary.error} erro(s)
                  </span>
                )}
                <span className="text-slate-400">{lines.length} total</span>
              </div>

              {/* Right: retry + import buttons */}
              <div
                className={cn(
                  "flex flex-col items-end gap-0.5",
                  mobile && "w-full items-stretch"
                )}
              >
                <div
                  className={cn(
                    "flex items-center gap-2",
                    mobile && [
                      "grid w-full",
                      (summary?.error || 0) > 0 ? "grid-cols-2" : "grid-cols-1",
                    ]
                  )}
                >
                  {(summary?.error || 0) > 0 && (
                    <Form
                      method="post"
                      action={`/admin/import-stock-movements/${batchId}`}
                    >
                      <input
                        type="hidden"
                        name="_action"
                        value="batch-retry-errors"
                      />
                      <input
                        type="hidden"
                        name="batchId"
                        value={selectedBatch.id}
                      />
                      <button
                        type="submit"
                        disabled={isImportingBatch}
                        className={cn(
                          "flex items-center gap-2 rounded-lg border border-orange-300 bg-orange-50 px-4 py-2 text-sm font-semibold text-orange-700 transition hover:bg-orange-100 disabled:cursor-not-allowed disabled:opacity-40",
                          mobile && "h-11 w-full justify-center rounded-xl"
                        )}
                      >
                        <RotateCcw className="h-4 w-4" />
                        Retentar ({summary.error})
                      </button>
                    </Form>
                  )}
                  <ImportBatchSubmitDialog
                    batchId={selectedBatch.id}
                    batchCreatedAt={selectedBatch.createdAt}
                    preserveLineDates={preservesLineDates(selectedBatch)}
                    readyToImport={summary?.readyToImport || 0}
                    isImportingBatch={isImportingBatch}
                    lines={lines}
                    variant="primary"
                    buttonClassName={
                      mobile
                        ? "h-11 w-full justify-center rounded-xl"
                        : undefined
                    }
                  />
                </div>
                {importDisabledReason && (
                  <span className="text-[11px] text-slate-400">
                    {importDisabledReason}
                  </span>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}
    </TooltipProvider>
  );
}

export function AdminImportStockMovementsBatchLinesRoute({
  forcedStatus = null,
  layout = "cards",
}: {
  forcedStatus?: string | null;
  layout?: ImportStockLinesLayout;
}) {
  const context =
    useOutletContext<AdminImportStockMovementsBatchOutletContext>();
  return (
    <ImportStockLinesPanel
      context={context}
      forcedStatus={forcedStatus}
      layout={layout}
    />
  );
}
