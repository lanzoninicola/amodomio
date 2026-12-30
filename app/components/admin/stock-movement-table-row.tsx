import { Link, useFetcher } from "@remix-run/react";
import { Eye, Trash2 } from "lucide-react";
import type { ReactNode } from "react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "~/components/ui/alert-dialog";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import {
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "~/components/ui/table";
import {
  getStockMovementDirectionLabel,
  getStockMovementTypeLabel,
  normalizeStockMovementDirection,
} from "~/domain/stock-movement/stock-movement-types";

function formatDate(value: unknown) {
  if (!value) return "-";
  const d = new Date(String(value));
  if (Number.isNaN(d.getTime())) return "-";
  return d.toLocaleString("pt-BR");
}

function extractSupplierNoteInvoiceDate(row: any) {
  const note =
    row?.Line?.metadata?.supplierNote || row?.metadata?.supplierNote || null;
  return (
    note?.data_emissao ||
    note?.dataEntrada ||
    note?.data_entrada ||
    note?.dataCadastro ||
    note?.data_cadastro ||
    null
  );
}

function getMovementCostTotal(row: any) {
  return row?.Line?.costTotalAmount ?? row?.metadata?.costTotalAmount ?? null;
}

function formatMoney(value: unknown) {
  const n = Number(value);
  if (!Number.isFinite(n)) return "-";
  return n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function formatDecimal(value: unknown) {
  const n = Number(value);
  if (!Number.isFinite(n)) return "-";
  return n.toLocaleString("pt-BR", {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  });
}

function movementDirectionBadgeClass(direction: unknown) {
  const normalized = normalizeStockMovementDirection(direction);
  if (normalized === "exit") return "border-rose-200 bg-rose-50 text-rose-700";
  if (normalized === "neutral")
    return "border-violet-200 bg-violet-50 text-violet-700";
  return "border-sky-200 bg-sky-50 text-sky-700";
}

function DeleteStockMovementButton({ row }: { row: any }) {
  const fetcher = useFetcher<any>();
  const isDeleting = fetcher.state !== "idle";
  const isImportLinked = Boolean(row.batchId && row.lineId);
  const isDeleted = Boolean(row.deletedAt);

  if (isDeleted) {
    return (
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled
        className="h-8 w-8 p-0 text-slate-300"
      >
        <Trash2 size={15} />
      </Button>
    );
  }

  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8 w-8 border-rose-200 p-0 text-rose-700 hover:bg-rose-50"
          title="Eliminar movimentação"
          aria-label="Eliminar movimentação"
        >
          <Trash2 size={15} />
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Eliminar movimentação de estoque?</AlertDialogTitle>
          <AlertDialogDescription>
            {isImportLinked
              ? "Esta movimentação está vinculada a um lote de importação. Ao eliminar, a linha do lote será atualizada e ficará pronta para importar novamente."
              : "Esta movimentação será marcada como eliminada e deixará de contar no histórico ativo de custos."}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <fetcher.Form method="post" action="/admin/stock-movements?index">
          <input type="hidden" name="_action" value="movement-delete" />
          <input type="hidden" name="movementId" value={row.id} />
          {row.batchId ? (
            <input type="hidden" name="batchId" value={row.batchId} />
          ) : null}
          {row.lineId ? (
            <input type="hidden" name="lineId" value={row.lineId} />
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel type="button">Cancelar</AlertDialogCancel>
            <Button type="submit" variant="destructive" disabled={isDeleting}>
              {isDeleting ? "Eliminando..." : "Eliminar"}
            </Button>
          </AlertDialogFooter>
        </fetcher.Form>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function StockMovementTableHeader() {
  return (
    <TableHeader className="bg-slate-50/80">
      <TableRow className="hover:bg-slate-50/80">
        <TableHead className="px-3 py-2 text-xs">Movimentação</TableHead>
        <TableHead className="px-3 py-2 text-xs">
          Fornecedor / Documento
        </TableHead>
        <TableHead className="px-3 py-2 text-xs">Produto</TableHead>
        <TableHead className="px-3 py-2 text-xs">Direção</TableHead>
        <TableHead className="px-3 py-2 text-xs">Quantidade</TableHead>
        <TableHead className="px-3 py-2 text-xs">Custo</TableHead>
        <TableHead className="px-3 py-2 text-xs">Origem</TableHead>
        <TableHead className="px-3 py-2 text-xs">Ações</TableHead>
      </TableRow>
    </TableHeader>
  );
}

export function StockMovementTableRow({
  row,
  returnTo,
  extraActions,
}: {
  row: any;
  returnTo: string;
  extraActions?: ReactNode;
}) {
  return (
    <TableRow className="border-slate-100 align-top">
      <TableCell className="px-3 py-3 text-xs text-slate-700">
        <div className="font-medium text-slate-900">
          {formatDate(row.movementAt)}
        </div>
        <div className="text-slate-500">
          lançado em {formatDate(row.appliedAt)}
        </div>
        <div className="text-slate-400">mov. {row.id}</div>
        <div className="text-slate-400">linha {row.Line?.rowNumber ?? "-"}</div>
      </TableCell>
      <TableCell className="px-3 py-3 text-xs text-slate-700">
        <div className="font-medium text-slate-900">
          {row.supplierName || "Sem fornecedor"}
        </div>
        <div className="text-slate-500">Doc. {row.invoiceNumber || "-"}</div>
        <div className="text-slate-400">
          {extractSupplierNoteInvoiceDate(row)
            ? `NF em ${formatDate(extractSupplierNoteInvoiceDate(row))}`
            : "data NF indisponível"}
        </div>
      </TableCell>
      <TableCell className="px-3 py-3 text-xs text-slate-700">
        {row.itemId && row.Item?.name ? (
          <Link
            to={`/admin/items/${row.itemId}`}
            className="font-medium text-slate-900 hover:underline"
          >
            {row.Item.name}
          </Link>
        ) : (
          <div className="font-medium text-slate-900">
            {row.Item?.name || "Item removido"}
          </div>
        )}
        <div className="text-slate-500">
          origem: {row.Line?.ingredientName || "-"}
        </div>
        <div className="text-slate-400">{row.Item?.classification || "-"}</div>
      </TableCell>
      <TableCell className="px-3 py-3 text-xs">
        <Badge
          variant="outline"
          className={movementDirectionBadgeClass(row.direction)}
        >
          {getStockMovementDirectionLabel(row.direction)}
        </Badge>
        <div className="mt-1 text-slate-500">
          {getStockMovementTypeLabel(row.movementType || "manual")}
        </div>
      </TableCell>
      <TableCell className="px-3 py-3 text-xs text-slate-700">
        <div className="font-medium text-slate-900">
          {formatDecimal(
            row.quantityAmount ?? row.Line?.qtyEntry ?? row.Line?.qtyConsumption
          )}{" "}
          {row.quantityUnit ||
            row.Line?.unitEntry ||
            row.Line?.unitConsumption ||
            ""}
        </div>
        {row.Line ? (
          <div className="text-slate-500">
            origem:{" "}
            {formatDecimal(row.Line?.qtyEntry ?? row.Line?.qtyConsumption)}{" "}
            {row.Line?.unitEntry || row.Line?.unitConsumption || ""}
          </div>
        ) : null}
      </TableCell>
      <TableCell className="px-3 py-3 text-xs text-slate-700">
        <div className="font-medium text-slate-900">
          {formatMoney(row.newCostAtImport)} /{" "}
          {row.newCostUnitAtImport || row.movementUnit || "-"}
        </div>
        <div className="text-slate-500">
          total: {formatMoney(getMovementCostTotal(row))}
        </div>
        <div className="text-slate-400">
          antes: {formatMoney(row.lastCostAtImport)} /{" "}
          {row.lastCostUnitAtImport || "-"}
        </div>
      </TableCell>
      <TableCell className="px-3 py-3 text-xs text-slate-700">
        <div className="flex flex-col gap-2">
          <div>
            <Badge
              variant="outline"
              className="border-slate-200 bg-slate-50 text-slate-700"
            >
              {getStockMovementTypeLabel(row.movementType || "manual")}
            </Badge>
          </div>
          {row.batchId ? (
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-2">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                Lote
              </div>
              <Link
                to={`/admin/import-stock-movements/${row.batchId}`}
                className="mt-0.5 block font-medium text-slate-900 hover:underline"
              >
                {row.Batch?.name || row.batchId}
              </Link>
            </div>
          ) : (
            <div className="rounded-lg border border-dashed border-slate-200 px-2.5 py-2 text-slate-500">
              Origem sem lote vinculado
            </div>
          )}
          <div className="text-slate-400">item ID: {row.itemId}</div>
        </div>
      </TableCell>

      <TableCell className="px-3 py-3 text-xs text-slate-700">
        <div className="flex items-center gap-2">
          <Link
            to={`/admin/stock-movements/${row.id}?returnTo=${encodeURIComponent(
              returnTo
            )}`}
            className="inline-flex h-8 items-center gap-2 rounded-md border border-slate-200 px-3 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
            title="Editar movimentação"
            aria-label="Editar movimentação"
          >
            <Eye size={16} />
          </Link>
          {extraActions}
          <DeleteStockMovementButton row={row} />
        </div>
      </TableCell>
    </TableRow>
  );
}
