import type { ActionFunctionArgs, LoaderFunctionArgs } from "@remix-run/node";
import { Link, useLoaderData, useOutletContext } from "@remix-run/react";
import { Plus } from "lucide-react";
import { ChangeMovementItemDialog } from "~/components/admin/change-movement-item-dialog";
import {
  StockMovementTableHeader,
  StockMovementTableRow,
} from "~/components/admin/stock-movement-table-row";
import { Button } from "~/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableRow,
} from "~/components/ui/table";
import { buildAdminItemsMeta } from "~/domain/item/admin-items-meta";
import { authenticator } from "~/domain/auth/google.server";
import { itemPrismaEntity } from "~/domain/item/item.prisma.entity.server";
import { changeStockMovementItem } from "~/domain/stock-movement/stock-movement-change-item.server";
import { listStockMovementImportMovements } from "~/domain/stock-movement/stock-movement-import.server";
import { badRequest, ok, serverError } from "~/utils/http-response.server";
import type { AdminItemOutletContext } from "./admin.items.$id";

export const meta = buildAdminItemsMeta("Movimentações de estoque");

const WINDOW_DAYS = 30;
const PAGE_SIZE = 100;

function buildWindowStart() {
  const from = new Date();
  from.setDate(from.getDate() - WINDOW_DAYS);
  return from;
}

export async function loader({ params }: LoaderFunctionArgs) {
  try {
    const itemId = params.id;
    if (!itemId) return badRequest("Item inválido");

    const from = buildWindowStart();
    const result = await listStockMovementImportMovements({
      itemId,
      from,
      status: "all",
      page: 1,
      pageSize: PAGE_SIZE,
    });

    const items = await (itemPrismaEntity.client as any).item.findMany({
      where: { active: true, id: { not: itemId } },
      select: { id: true, name: true },
      orderBy: [{ name: "asc" }],
    });

    return ok({
      ...result,
      items,
      windowDays: WINDOW_DAYS,
      from: from.toISOString(),
    });
  } catch (error) {
    return serverError(error);
  }
}

export async function action({ request }: ActionFunctionArgs) {
  try {
    const formData = await request.formData();
    const movementId = String(formData.get("movementId") || "");
    const itemId = String(formData.get("itemId") || "");
    if (!movementId || !itemId) return badRequest("Selecione o novo item");

    const user = await authenticator.isAuthenticated(request);
    const result = await changeStockMovementItem({
      movementId,
      itemId,
      rememberItem: formData.get("rememberItem") === "on",
      actor: (user as any)?.email || (user as any)?.name || "admin",
    });
    return ok({ movementId, warning: result.warning });
  } catch (error) {
    return badRequest((error as Error).message);
  }
}

export default function AdminItemStockMovementsTab() {
  const loaderData = useLoaderData<typeof loader>();
  const { item } = useOutletContext<AdminItemOutletContext>();
  const payload = (loaderData as any)?.payload || {};
  const rows = (payload.rows || []) as any[];
  const summary = payload.summary || {
    total: 0,
    active: 0,
    deleted: 0,
    uniqueSuppliers: 0,
  };
  const pagination = payload.pagination || { totalItems: 0 };
  const windowDays = Number(payload.windowDays || WINDOW_DAYS);
  const from = payload.from
    ? new Date(String(payload.from))
    : buildWindowStart();
  const fromLabel = Number.isNaN(from.getTime())
    ? `${windowDays} dias`
    : from.toLocaleDateString("pt-BR");
  const isTruncated = Number(pagination.totalItems || 0) > rows.length;
  const currentPath = `/admin/items/${item.id}/stock-movements`;

  return (
    <div className="space-y-4">
      {!item.canStock ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Este item está com <span className="font-semibold">Tem estoque</span>{" "}
          desativado na aba Principal. Abaixo aparecem apenas movimentações já
          registradas.
        </div>
      ) : null}

      <section className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {[
          ["Movimentações", summary.total],
          ["Ativas", summary.active],
          ["Eliminadas", summary.deleted],
          ["Fornecedores", summary.uniqueSuppliers],
        ].map(([label, value]) => (
          <div
            key={String(label)}
            className="rounded-xl border border-slate-200 bg-white px-4 py-3"
          >
            <div className="text-[11px] uppercase tracking-wide text-slate-500">
              {label}
            </div>
            <div className="text-2xl font-semibold text-slate-950">
              {value as any}
            </div>
          </div>
        ))}
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
          <div className="space-y-1">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
              Últimos {windowDays} dias
            </h2>
            <p className="text-sm text-slate-600">
              Movimentações deste item desde {fromLabel}, incluindo registros
              ativos e eliminados.
            </p>
            <Link
              to={`/admin/stock-movements?itemId=${encodeURIComponent(
                item.id
              )}`}
              className="inline-flex text-sm font-medium text-slate-900 underline underline-offset-4 transition hover:text-slate-700"
            >
              Ver todas as movimentações do estoque deste produto
            </Link>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild size="sm">
              <Link
                to={`/admin/stock-movements/new?itemId=${encodeURIComponent(item.id)}`}
              >
                <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
                Novo movimento
              </Link>
            </Button>
            <Link
              to={`/admin/stock-movements?itemId=${encodeURIComponent(item.id)}`}
              className="inline-flex h-9 items-center justify-center rounded-md border border-slate-200 px-4 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
            >
              Ver listagem completa
            </Link>
          </div>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white">
        <div className="overflow-auto rounded-xl">
          <Table className="min-w-[1320px]">
            <StockMovementTableHeader />
            <TableBody>
              {rows.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={8}
                    className="px-3 py-10 text-center text-sm text-slate-500"
                  >
                    Nenhuma movimentação encontrada para este item nos últimos{" "}
                    {windowDays} dias.
                  </TableCell>
                </TableRow>
              ) : (
                rows.map((row) => (
                  <StockMovementTableRow
                    key={row.id}
                    row={row}
                    returnTo={currentPath}
                    extraActions={
                      <ChangeMovementItemDialog
                        movementId={row.id}
                        deleted={Boolean(row.deletedAt)}
                        items={payload.items || []}
                      />
                    }
                  />
                ))
              )}
            </TableBody>
          </Table>
        </div>

        {isTruncated ? (
          <div className="border-t border-slate-100 px-4 py-3 text-sm text-slate-500">
            Exibindo as primeiras {rows.length} movimentações do período. Use a
            listagem completa para refinar filtros.
          </div>
        ) : null}
      </section>
    </div>
  );
}
