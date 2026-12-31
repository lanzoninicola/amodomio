import { useState } from "react";
import { Link } from "@remix-run/react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  CircleHelp,
  MoreHorizontal,
  Target,
  TrendingUp,
} from "lucide-react";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "~/components/ui/popover";
import {
  profitabilityStatus,
  simulatedMenuMargin,
  type ProfitabilityVariation,
  type MenuCostRadar,
} from "~/domain/item/menu-profitability";

export type StrategicMenuRow = {
  id: string;
  name: string;
  groupName: string | null;
  sellingCategoryName: string | null;
  categoryName: string | null;
  channelVisible: boolean;
  commerciallyReady: boolean;
  totalVariations: number;
  channelPriceEntries: number;
  profits: ProfitabilityVariation[];
  menuEngineeringTag: { title: string; colorHEX: string } | null;
};
export type ProfitabilitySummary = {
  raise: number;
  healthy: number;
  missing: number;
};
const money = (value: number | null) =>
  value == null
    ? "—"
    : value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const percent = (value: number | null) =>
  value == null
    ? "—"
    : `${value.toLocaleString("pt-BR", {
        maximumFractionDigits: 1,
        minimumFractionDigits: 1,
      })}%`;
const sizeLabels: Record<string, string> = {
  "pizza-individual": "I",
  "pizza-small": "P",
  "pizza-medium": "M",
  "pizza-big": "G",
  "pizza-bigger": "F",
  "pizza-slice": "Fatia",
};
const sizeLabel = (profit: ProfitabilityVariation) =>
  sizeLabels[profit.sizeKey || ""] || profit.name.replace(/^tamanho\s+/i, "");

function marginColor(profit: ProfitabilityVariation) {
  if (profit.profitPerc == null || profit.price <= 0)
    return "bg-slate-100 text-slate-500";
  if (profit.profitPerc < 0) return "bg-red-700 text-white";
  if (profit.profitPerc < profit.targetMargin - 0.05)
    return "bg-amber-100 text-amber-950";
  return "bg-emerald-800 text-white";
}

function PriceSimulation({
  row,
  open,
  onOpenChange,
}: {
  row: StrategicMenuRow;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [prices, setPrices] = useState<Record<string, string>>({});
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Simular reajuste · {row.name}</DialogTitle>
          <DialogDescription>
            Base: fichas salvas, DNA e taxas do canal. A simulação não altera
            preços. Sugestão para atingir a meta de cada tamanho.
          </DialogDescription>
        </DialogHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-slate-500">
                <th className="p-2">Tamanho</th>
                <th className="p-2">Atual</th>
                <th className="p-2">Simulado (R$)</th>
                <th className="p-2">Lucro / meta</th>
              </tr>
            </thead>
            <tbody>
              {row.profits.map((profit) => {
                const raw = prices[profit.variationId];
                const value =
                  raw === undefined
                    ? profit.recommendedPrice ?? profit.price
                    : Number(raw.replace(",", "."));
                const margin = simulatedMenuMargin(profit, value);
                return (
                  <tr
                    key={profit.variationId}
                    className="border-b border-slate-100"
                  >
                    <th scope="row" className="p-2 text-left font-medium">
                      {sizeLabel(profit)}
                    </th>
                    <td className="p-2 whitespace-nowrap">
                      {money(profit.price)}
                    </td>
                    <td className="p-2">
                      <input
                        aria-label={`Preço simulado: ${profit.name}`}
                        type="number"
                        min="0.01"
                        step="0.01"
                        disabled={profit.baseCostAmount == null}
                        value={
                          raw ?? String(profit.recommendedPrice ?? profit.price)
                        }
                        onChange={(event) =>
                          setPrices((current) => ({
                            ...current,
                            [profit.variationId]: event.target.value,
                          }))
                        }
                        className="h-9 w-28 rounded-md border border-slate-300 px-2 tabular-nums disabled:opacity-40"
                      />
                    </td>
                    <td className="p-2 tabular-nums">
                      <span
                        className={
                          margin == null
                            ? "text-slate-500"
                            : margin < profit.targetMargin - 0.05
                            ? "text-amber-700"
                            : "text-emerald-700"
                        }
                      >
                        {percent(margin)}
                      </span>
                      <span className="block text-xs text-slate-500">
                        Meta {percent(profit.targetMargin)}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-slate-500">
          Sem sugestão quando faltam custos ou quando DNA, taxas e meta somam
          100% ou mais. Revise as fichas antes de aplicar.
        </p>
        <Button asChild className="justify-self-end">
          <Link to={`/admin/items/${row.id}/venda/precos`}>
            Revisar preços <ArrowRight className="ml-2 h-4 w-4" />
          </Link>
        </Button>
      </DialogContent>
    </Dialog>
  );
}

export function StrategicMenuCard({
  row,
  radar,
  loading = false,
}: {
  row: StrategicMenuRow;
  radar?: MenuCostRadar;
  loading?: boolean;
}) {
  const [simulationOpen, setSimulationOpen] = useState(false);
  const status = profitabilityStatus(row.profits);
  const rises = radar?.byItem[row.id] || [];
  const missing =
    status === "missing" ||
    !row.commerciallyReady ||
    row.channelPriceEntries < row.totalVariations;
  const raised = status === "raise";
  const color = missing
    ? "border-l-slate-400"
    : raised
    ? "border-l-red-500"
    : rises.length
    ? "border-l-amber-400"
    : "border-l-emerald-500";
  const suggestion = row.profits
    .filter(
      (profit) =>
        profit.price > 0 &&
        profit.recommendedPrice != null &&
        profit.recommendedPrice > profit.price + 0.05
    )
    .sort(
      (a, b) => b.recommendedPrice! - b.price - (a.recommendedPrice! - a.price)
    )[0];
  return (
    <article
      className={`flex min-w-0 flex-col rounded-xl border border-slate-200 border-l-[5px] bg-white p-4 shadow-sm ${color}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <Link
            to={`/admin/items/${row.id}`}
            className="text-lg font-semibold text-slate-950 hover:underline"
          >
            {row.name}
          </Link>
          <p className="mt-0.5 text-xs text-slate-500">
            {row.groupName || row.sellingCategoryName || row.categoryName}
          </p>
        </div>
        <Popover>
          <PopoverTrigger asChild>
            <Button
              size="icon"
              variant="ghost"
              className="h-8 w-8 shrink-0"
              aria-label={`Detalhes de ${row.name}`}
            >
              <MoreHorizontal className="h-4 w-4" />
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-56 space-y-1 p-2">
            <Link
              className="block rounded px-3 py-2 text-sm hover:bg-slate-100"
              to={`/admin/items/${row.id}/item-cost-sheets`}
            >
              Fichas e custos
            </Link>
            <Link
              className="block rounded px-3 py-2 text-sm hover:bg-slate-100"
              to={`/admin/items/${row.id}/venda/precos`}
            >
              Preços por tamanho
            </Link>
            <Link
              className="block rounded px-3 py-2 text-sm hover:bg-slate-100"
              to={`/admin/items/${row.id}`}
            >
              Abrir cadastro
            </Link>
            {row.menuEngineeringTag ? (
              <p className="border-t px-3 pt-2 text-xs text-slate-500">
                Classificação vinculada: {row.menuEngineeringTag.title}
              </p>
            ) : null}
          </PopoverContent>
        </Popover>
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5">
        <Badge
          variant="outline"
          className={
            missing
              ? "border-slate-200 text-slate-600"
              : raised
              ? "border-red-200 bg-red-50 text-red-700"
              : rises.length
              ? "border-amber-200 bg-amber-50 text-amber-800"
              : "border-emerald-200 bg-emerald-50 text-emerald-700"
          }
        >
          {missing ? (
            <CircleHelp className="mr-1 h-3.5 w-3.5" />
          ) : raised ? (
            <AlertTriangle className="mr-1 h-3.5 w-3.5" />
          ) : rises.length ? (
            <TrendingUp className="mr-1 h-3.5 w-3.5" />
          ) : (
            <CheckCircle2 className="mr-1 h-3.5 w-3.5" />
          )}
          {missing
            ? "Revisar dados"
            : raised
            ? "Reajustar"
            : rises.length
            ? "Custo em alta"
            : "Na meta"}
        </Badge>
        {!row.channelVisible ? <Badge variant="outline">Oculto</Badge> : null}
      </div>
      <div className="mt-4 flex min-h-12 items-center justify-between gap-3">
        {rises.length ? (
          <Popover>
            <PopoverTrigger asChild>
              <Link
                to={`/admin/weekly-cost-review?reportId=${encodeURIComponent(
                  radar?.reportId || ""
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="min-w-0 text-left text-xs text-amber-800 hover:underline"
                aria-label={`Abrir Radar de ${rises[0].name} em nova aba`}
              >
                <span className="flex items-center gap-1 font-semibold">
                  <TrendingUp className="h-4 w-4 shrink-0" />
                  <span className="truncate">{rises[0].name}</span> +
                  {percent(rises[0].changePercent)}
                </span>
                <span className="mt-1 block text-[11px] text-slate-500">
                  Radar · {rises[0].comparison === "week" ? "semana" : "mês"}
                  {rises.length > 1
                    ? ` · +${rises.length - 1} ingrediente(s)`
                    : ""}
                </span>
              </Link>
            </PopoverTrigger>
            <PopoverContent className="space-y-2 text-xs">
              <p className="font-semibold">Altas no relatório salvo</p>
              {rises.map((rise) => (
                <p key={rise.id}>
                  {rise.name} <strong>+{percent(rise.changePercent)}</strong> ·{" "}
                  {rise.comparison === "week" ? "semana" : "mês"}
                </p>
              ))}
              <p className="text-slate-500">
                Alta do ingrediente; não representa a alta percentual do sabor.
              </p>
              <Link
                className="block text-blue-700 hover:underline"
                target="_blank"
                rel="noopener noreferrer"
                to={`/admin/weekly-cost-review?reportId=${encodeURIComponent(
                  radar?.reportId || ""
                )}`}
              >
                Ver origem no Radar ↗
              </Link>
            </PopoverContent>
          </Popover>
        ) : (
          <span className="text-xs text-slate-400">
            {loading
              ? "Consultando Radar…"
              : radar?.state === "error"
              ? "Radar indisponível"
              : radar?.state === "empty"
              ? "Sem relatório salvo"
              : "Sem alta vinculada no relatório"}
          </span>
        )}
        <Popover>
          <PopoverTrigger asChild>
            <button
              type="button"
              className="flex shrink-0 items-center gap-1 text-xs text-slate-500"
              aria-label={`Meta de lucro de ${row.name}`}
            >
              <Target className="h-4 w-4" /> Meta
            </button>
          </PopoverTrigger>
          <PopoverContent className="text-xs">
            {row.profits.map((profit) => (
              <p key={profit.variationId}>
                {profit.name}: {percent(profit.targetMargin)}
              </p>
            ))}
            <p className="mt-2 text-slate-500">
              Lucro calculado com DNA e taxas. Base: fichas salvas.
            </p>
          </PopoverContent>
        </Popover>
      </div>
      <div className="mt-3 border-t border-slate-100 pt-3">
        <p className="mb-2 text-xs font-semibold text-slate-600">
          Lucro por tamanho
        </p>
        <div className="grid grid-cols-4 gap-1.5">
          {row.profits.map((profit) => (
            <Popover key={profit.variationId}>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  className={`min-w-0 rounded-lg px-1 py-3 text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${marginColor(
                    profit
                  )}`}
                  aria-label={`${profit.name}: lucro ${percent(
                    profit.profitPerc
                  )}, meta ${percent(profit.targetMargin)}`}
                >
                  <span className="block truncate text-xs">
                    {sizeLabel(profit)}
                  </span>
                  <strong className="mt-1 block text-base tabular-nums">
                    {percent(profit.profitPerc)}
                  </strong>
                </button>
              </PopoverTrigger>
              <PopoverContent className="space-y-1 text-xs">
                <p className="font-semibold">{profit.name}</p>
                <p>
                  Lucro {percent(profit.profitPerc)} · Meta{" "}
                  {percent(profit.targetMargin)}
                </p>
                <p>
                  Venda {money(profit.price)} · Lucro{" "}
                  {money(profit.profitAmount)}
                </p>
                <p>Sugerido {money(profit.recommendedPrice)}</p>
              </PopoverContent>
            </Popover>
          ))}
        </div>
        {!row.profits.length ? (
          <p className="py-3 text-xs text-slate-500">Sem preços neste canal</p>
        ) : null}
      </div>
      <div className="mt-auto pt-4">
        {suggestion ? (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
            <div>
              <span className="block text-[11px] text-slate-500">
                Sugestão · {sizeLabel(suggestion)}
              </span>
              <span className="mr-2 text-xs text-slate-400 line-through">
                {money(suggestion.price)}
              </span>
              <strong className="text-sm text-slate-900">
                {money(suggestion.recommendedPrice)}
              </strong>
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setSimulationOpen(true)}
            >
              Simular <ArrowRight className="ml-1 h-3.5 w-3.5" />
            </Button>
          </div>
        ) : row.profits.length ? (
          <Button
            variant="ghost"
            size="sm"
            className="w-full text-slate-500"
            onClick={() => setSimulationOpen(true)}
          >
            Simular preços <ArrowRight className="ml-1 h-3.5 w-3.5" />
          </Button>
        ) : null}
      </div>
      <PriceSimulation
        row={row}
        open={simulationOpen}
        onOpenChange={setSimulationOpen}
      />
    </article>
  );
}

export function MenuProfitabilityView({
  rows,
  summary,
  radar,
  loading = false,
}: {
  rows: StrategicMenuRow[];
  summary: ProfitabilitySummary;
  radar?: MenuCostRadar;
  loading?: boolean;
}) {
  const metrics = [
    {
      label: "Reajustar",
      value: summary.raise,
      Icon: AlertTriangle,
      color: "border-red-100 bg-red-50 text-red-700",
    },
    {
      label: "Custo em alta",
      value:
        loading || !radar || radar.state !== "available"
          ? "—"
          : Object.keys(radar.byItem).length,
      Icon: TrendingUp,
      color: "border-amber-100 bg-amber-50 text-amber-800",
    },
    {
      label: "Na meta",
      value: summary.healthy,
      Icon: CheckCircle2,
      color: "border-emerald-100 bg-emerald-50 text-emerald-700",
    },
    {
      label: "Revisar dados",
      value: summary.missing,
      Icon: CircleHelp,
      color: "border-slate-200 bg-slate-50 text-slate-600",
    },
  ];
  return (
    <div className="space-y-4 py-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {metrics.map(({ label, value, Icon, color }) => (
          <div
            key={label}
            className={`flex items-center gap-3 rounded-lg border px-4 py-3 ${color}`}
          >
            <Icon className="h-6 w-6 shrink-0" />
            <strong className="text-2xl tabular-nums">{value}</strong>
            <span className="text-sm">{label}</span>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <span>
          Todos os itens do filtro · altas podem incluir itens na meta.
        </span>
        {loading ? (
          <span role="status">Carregando Radar…</span>
        ) : (
          <Link
            to={
              radar?.reportId
                ? `/admin/weekly-cost-review?reportId=${encodeURIComponent(
                    radar.reportId
                  )}`
                : "/admin/weekly-cost-review"
            }
            className="hover:underline"
          >
            {radar?.state === "available"
              ? `Radar ${
                  radar.savedAt
                    ? new Date(radar.savedAt).toLocaleDateString("pt-BR", {
                        timeZone: "America/Sao_Paulo",
                      })
                    : ""
                }${!radar.current ? " · período anterior" : ""}${
                  radar.partial ? " · recálculo parcial" : ""
                } ↗`
              : radar?.state === "error"
              ? "Radar indisponível · tentar novamente ↗"
              : "Sem relatório salvo · abrir Radar ↗"}
          </Link>
        )}
      </div>
      {radar?.partial ? (
        <p className="rounded-md bg-amber-50 p-2 text-xs text-amber-800">
          O Radar contém falhas de recálculo. Confira as fichas dos produtos
          afetados antes de reajustar.
        </p>
      ) : null}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
        {rows.map((row) => (
          <StrategicMenuCard
            key={row.id}
            row={row}
            radar={radar}
            loading={loading}
          />
        ))}
      </div>
      {!rows.length ? (
        <p className="py-10 text-center text-sm text-slate-500">
          Nenhum item encontrado para este canal com os filtros atuais.
        </p>
      ) : null}
      <div className="flex flex-wrap gap-x-4 gap-y-2 border-t border-slate-100 pt-3 text-xs text-slate-500">
        <span>🟠 Abaixo da meta do canal</span>
        <span>🟢 Na meta ou acima</span>
        <span>🔴 Lucro negativo</span>
        <span>Fichas salvas · inclui DNA e taxas</span>
      </div>
    </div>
  );
}
