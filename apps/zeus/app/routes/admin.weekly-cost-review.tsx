import {
  defer,
  redirect,
  type LoaderFunctionArgs,
  type SerializeFrom,
} from "@remix-run/node";
import { Await, Link, useLoaderData } from "@remix-run/react";
import { Suspense, useState } from "react";
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  FileText,
  Info,
  Package,
  Search,
} from "lucide-react";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import type { loadWeeklyCostReview } from "~/domain/costs/weekly-cost-review.server";
import {
  loadLatestWeeklyCostReport,
  loadWeeklyCostReportById,
} from "~/domain/costs/weekly-cost-report-snapshot.server";

import { authenticator } from "~/domain/auth/google.server";

export async function loader({ request }: LoaderFunctionArgs) {
  if (!(await authenticator.isAuthenticated(request))) throw redirect("/login");
  return defer(
    {
      payload: new URL(request.url).searchParams.get("reportId")
        ? loadWeeklyCostReportById(
            new URL(request.url).searchParams.get("reportId")!
          )
        : loadLatestWeeklyCostReport(),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
const money = (value: number | null) =>
  value == null
    ? "—"
    : value.toLocaleString("pt-BR", {
        style: "currency",
        currency: "BRL",
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
const date = (value: string | Date) =>
  new Date(value).toLocaleDateString("pt-BR", {
    timeZone: "America/Sao_Paulo",
  });
const labels: Record<string, string> = {
  rise: "Revisar alta",
  drop: "Revisar queda",
  stable: "Estável",
  "no-baseline": "Sem base anterior",
  "no-purchases": "Sem custo válido",
};

type Report = SerializeFrom<typeof loadWeeklyCostReview>;
const statusStyles: Record<string, string> = {
  rise: "bg-red-50 text-red-700 ring-red-200",
  drop: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  stable: "bg-slate-100 text-slate-600 ring-slate-200",
  "no-baseline": "bg-amber-50 text-amber-800 ring-amber-200",
  "no-purchases": "bg-slate-100 text-slate-600 ring-slate-200",
};
const filters = [
  { value: "all", label: "Todos" },
  ...Object.entries(labels).map(([value, label]) => ({ value, label })),
];

function ReviewReport({ report }: { report: Report }) {
  const [selectedItem, setSelectedItem] = useState<
    Report["items"][number] | null
  >(null);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const normalize = (value: string) =>
    value
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLocaleLowerCase("pt-BR");
  const items = report.items.filter(
    (item) =>
      (status === "all" || item.status === status) &&
      normalize(item.name).includes(normalize(query.trim()))
  );
  const priceReviews = report.priceReviews.filter((row) => row.status !== "ok");
  const metrics = [
    {
      label: "Insumos em alta",
      value: report.summary.rises,
      icon: ArrowUpRight,
      color: "bg-red-50 text-red-700",
      hint: "Alta semanal ou mensal de pelo menos 5%",
    },
    {
      label: "Insumos em queda",
      value: report.summary.drops,
      icon: ArrowDownRight,
      color: "bg-emerald-50 text-emerald-700",
      hint: "Queda semanal ou mensal de pelo menos 5%",
    },
    {
      label: "Fichas afetadas",
      value: report.summary.affectedSheets,
      icon: FileText,
      color: "bg-slate-100 text-slate-600",
      hint: "Com vínculo aos insumos",
    },
    {
      label: "Produtos afetados",
      value: report.summary.affectedProducts,
      icon: Package,
      color: "bg-slate-100 text-slate-600",
      hint: "Impacto potencial no cardápio",
    },
  ];

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
        <CalendarDays className="h-4 w-4" aria-hidden="true" />
        <span>
          Semana de{" "}
          <strong className="font-medium text-slate-900">
            {date(report.period.start)} a{" "}
            {date(new Date(+new Date(report.period.end) - 1))}
          </strong>
        </span>
        <span className="text-xs">
          Referência mensal:{" "}
          {date(new Date(+new Date(report.period.monthReference) - 1))}
        </span>
        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs">
          Resultado do job
        </span>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {metrics.map(({ label, value, icon: Icon, color, hint }) => (
          <div
            key={label}
            className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-medium text-slate-600">{label}</p>
              <span className={`rounded-lg p-2 ${color}`}>
                <Icon className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>
            <p className="mt-2 text-3xl font-semibold tabular-nums tracking-tight text-slate-900">
              {value}
            </p>
            <p className="mt-1 text-xs text-slate-500">{hint}</p>
          </div>
        ))}
      </div>
      <div className="flex items-start gap-3 rounded-xl border border-blue-100 bg-blue-50/60 p-4 text-sm text-blue-900">
        <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <p>
          Confira as fichas vinculadas antes de revisar margem e preço por
          tamanho e canal. Esta análise indica impacto potencial e não recalcula
          custos nem altera preços.
        </p>
      </div>
      {report.excludedSamples > 0 && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <strong>{report.excludedSamples} registros desconsiderados</strong>{" "}
          por custo inválido, unidade sem conversão ou exclusão das métricas.
        </p>
      )}
      {priceReviews.length > 0 && (
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 p-5">
            <div>
              <h2 className="font-semibold text-slate-900">
                Preços de venda para revisar{" "}
                <span className="ml-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs text-amber-800">
                  {priceReviews.length}
                </span>
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Sugestões por variação e canal, com as fichas e configurações
                atuais.
              </p>
            </div>
            <Button asChild variant="outline" size="sm">
              <Link to="/admin/vendas/sell-price-management/revisao-precos">
                Revisar preços{" "}
                <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
          </div>
          <div className="max-h-96 overflow-y-auto divide-y divide-slate-100">
            {priceReviews.map((row, index) => (
              <div
                key={`${row.itemId}:${row.variationName}:${row.channelName}:${index}`}
                className="grid gap-3 p-5 lg:grid-cols-2 lg:items-center"
              >
                <div className="min-w-0">
                  <p className="break-words font-medium text-slate-900">
                    {row.itemName}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {row.variationName} · {row.channelName}
                  </p>
                </div>
                <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                  <div>
                    <dt className="text-xs text-slate-500">Venda atual</dt>
                    <dd className="mt-1 tabular-nums">
                      {money(row.currentPrice)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Sugerido</dt>
                    <dd className="mt-1 font-semibold tabular-nums">
                      {money(row.recommendedPrice)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Margem</dt>
                    <dd className="mt-1 tabular-nums">
                      {row.marginPercent == null
                        ? "Sem dados"
                        : `${row.marginPercent.toFixed(2)}%`}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Meta</dt>
                    <dd className="mt-1 tabular-nums">
                      {row.targetMarginPercent}%
                    </dd>
                  </div>
                </dl>
              </div>
            ))}
          </div>
        </section>
      )}
      <section className="space-y-4" aria-labelledby="ingredients-title">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h2
              id="ingredients-title"
              className="text-lg font-semibold text-slate-900"
            >
              Comparação por insumo
            </h2>
            <p className="mt-1 text-sm text-slate-500" role="status">
              {items.length} de {report.items.length} insumos exibidos
            </p>
          </div>
          <div className="relative w-full sm:max-w-xs">
            <Search
              className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400"
              aria-hidden="true"
            />
            <Input
              type="search"
              aria-label="Buscar insumo pelo nome"
              placeholder="Buscar insumo…"
              className="bg-white pl-9"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
        </div>
        <div
          className="flex flex-wrap gap-2"
          role="group"
          aria-label="Filtrar por situação"
        >
          {filters.map((filter) => (
            <Button
              key={filter.value}
              variant={status === filter.value ? "default" : "outline"}
              size="sm"
              aria-pressed={status === filter.value}
              onClick={() => setStatus(filter.value)}
            >
              {filter.label}
            </Button>
          ))}
        </div>
        {!items.length && (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white px-5 py-12 text-center">
            <Package
              className="mx-auto mb-3 h-8 w-8 text-slate-400"
              aria-hidden="true"
            />
            <p className="font-medium text-slate-900">
              {report.items.length
                ? "Nenhum insumo corresponde à busca"
                : "Nenhuma compra encontrada no período"}
            </p>
            <p className="mt-1 text-sm text-slate-500">
              {report.items.length
                ? "Tente outro nome ou remova os filtros."
                : "As compras importadas aparecerão aqui para comparação."}
            </p>
            {report.items.length > 0 && (
              <Button
                variant="outline"
                size="sm"
                className="mt-4"
                onClick={() => {
                  setQuery("");
                  setStatus("all");
                }}
              >
                Limpar filtros
              </Button>
            )}
          </div>
        )}
        <div className="grid gap-4 lg:grid-cols-2">
          {items.map((item) => (
            <article
              key={`${item.itemId}:${item.variationId}`}
              className="min-w-0 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <button
                  type="button"
                  aria-haspopup="dialog"
                  className="min-w-0 break-words text-left font-semibold text-slate-900 underline decoration-slate-300 underline-offset-4 hover:text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                  onClick={() => setSelectedItem(item)}
                >
                  {item.name}
                </button>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset ${
                    statusStyles[item.status]
                  }`}
                >
                  {item.status === "rise" && (
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {item.status === "drop" && (
                    <ArrowDownRight
                      className="h-3.5 w-3.5"
                      aria-hidden="true"
                    />
                  )}
                  {labels[item.status]}
                </span>
              </div>
              <dl className="mt-4 grid gap-3 rounded-lg bg-slate-50 p-3 sm:grid-cols-3">
                <div>
                  <dt className="text-xs text-slate-500">
                    Último custo conhecido
                  </dt>
                  <dd className="mt-1 break-words text-lg font-semibold tabular-nums text-slate-900">
                    {money(item.recentAverage)}
                  </dd>
                  <dd className="mt-1 text-xs text-slate-500">
                    {item.lastPurchaseAt
                      ? `Compra em ${date(item.lastPurchaseAt)}`
                      : "Sem compra válida"}
                  </dd>
                </div>
                {[
                  {
                    label: "Semana anterior",
                    cost: item.baselineAverage,
                    at: item.previousWeekPurchaseAt,
                    change: item.changePercent,
                    status: item.weeklyStatus,
                  },
                  {
                    label: "Mês anterior",
                    cost: item.monthlyReferenceCost,
                    at: item.previousMonthPurchaseAt,
                    change: item.monthlyChangePercent,
                    status: item.monthlyStatus,
                  },
                ].map((reference) => (
                  <div key={reference.label}>
                    <dt className="text-xs text-slate-500">
                      {reference.label}
                    </dt>
                    <dd className="mt-1 break-words text-lg font-semibold tabular-nums text-slate-700">
                      {money(reference.cost)}
                    </dd>
                    <dd
                      className={`mt-1 inline-block rounded px-1.5 py-0.5 text-xs font-medium ${
                        statusStyles[reference.status]
                      }`}
                    >
                      {reference.change == null
                        ? "Sem histórico para comparar"
                        : `${
                            reference.change > 0 ? "+" : ""
                          }${reference.change.toFixed(2)}%`}
                    </dd>
                    <dd className="mt-1 text-xs text-slate-500">
                      {reference.at
                        ? `Compra em ${date(reference.at)}`
                        : "Nenhuma referência anterior"}
                    </dd>
                  </div>
                ))}
              </dl>
              <p className="mt-2 break-words text-xs text-slate-500">
                Por {item.unit || "unidade não definida"} · {item.recentSamples}{" "}
                compras na semana
              </p>
              {item.carriedForward && (
                <p className="mt-3 rounded-md border border-amber-100 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  Sem compras nesta semana. Custo mantido da última compra
                  válida, sem estimar um valor novo.
                </p>
              )}
              {item.affectedSheets.length > 0 ? (
                <div className="mt-4 border-t border-slate-100 pt-3">
                  <p className="mb-2 text-xs font-medium text-slate-500">
                    Fichas potencialmente afetadas ({item.affectedSheets.length}
                    )
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {item.affectedSheets.map((sheet) => (
                      <Link
                        key={sheet.id}
                        className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-slate-200 px-2.5 py-1.5 text-xs text-slate-700 hover:bg-slate-50 focus-visible:underline"
                        to={`/admin/item-cost-sheets/${sheet.id}/custos`}
                      >
                        <FileText
                          className="h-3.5 w-3.5 shrink-0"
                          aria-hidden="true"
                        />
                        <span className="break-words">
                          {sheet.name || "Abrir ficha"}
                        </span>
                      </Link>
                    ))}
                  </div>
                </div>
              ) : (
                (item.status === "rise" || item.status === "drop") && (
                  <p className="mt-4 border-t border-slate-100 pt-3 text-xs text-amber-800">
                    Nenhuma ficha vinculada. Confira o cadastro e os vínculos
                    deste insumo.
                  </p>
                )
              )}
            </article>
          ))}
        </div>
      </section>
      <Dialog
        open={selectedItem !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedItem(null);
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="break-words pr-5">
              Conferir insumo: {selectedItem?.name}
            </DialogTitle>
            <DialogDescription>
              Confira o histórico de custos ou as movimentações que deram origem
              aos valores do relatório.
            </DialogDescription>
          </DialogHeader>
          {selectedItem && (
            <div className="space-y-4">
              <div className="rounded-lg bg-slate-50 p-3 text-sm">
                <p className="text-slate-500">Último custo conhecido</p>
                <p className="mt-1 font-semibold">
                  {money(selectedItem.recentAverage)} /{" "}
                  {selectedItem.unit || "unidade não definida"}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {selectedItem.lastPurchaseAt
                    ? `Compra em ${date(selectedItem.lastPurchaseAt)}`
                    : "Sem compra válida"}
                </p>
              </div>
              <div className="grid gap-3">
                <Link
                  to={`/admin/cost-monitoring?itemId=${encodeURIComponent(
                    selectedItem.itemId
                  )}`}
                  onClick={() => setSelectedItem(null)}
                  className="flex items-center gap-3 rounded-lg border border-slate-200 p-4 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <FileText
                    className="h-5 w-5 shrink-0 text-slate-500"
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold">
                      Consulta de custo
                    </span>
                    <span className="mt-1 block text-xs text-slate-500">
                      Confira o histórico e a evolução do custo deste insumo.
                    </span>
                  </span>
                  <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </Link>
                <Link
                  to={`/admin/stock-movements?itemId=${encodeURIComponent(
                    selectedItem.itemId
                  )}`}
                  onClick={() => setSelectedItem(null)}
                  className="flex items-center gap-3 rounded-lg border border-slate-200 p-4 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Package
                    className="h-5 w-5 shrink-0 text-slate-500"
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold">
                      Movimentações de estoque
                    </span>
                    <span className="mt-1 block text-xs text-slate-500">
                      Verifique datas, quantidades e valores registrados para
                      este insumo.
                    </span>
                  </span>
                  <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </Link>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

export default function WeeklyCostReview() {
  const data = useLoaderData<typeof loader>();
  return (
    <div className="mx-auto flex w-full min-w-0 max-w-7xl flex-col gap-6 px-4 py-6 sm:px-6 sm:py-8">
      <header className="space-y-4">
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-widest text-slate-500">
            Gestão de custos
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">
            Revisão semanal de custos
          </h1>
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-500">
            Acompanhe as mudanças nas compras importadas e identifique o que
            precisa de atenção nas fichas e nos preços de venda.
          </p>
        </div>
        <nav
          aria-label="Ferramentas de custos"
          className="flex flex-wrap gap-2"
        >
          <Button asChild variant="outline" size="sm">
            <Link to="/admin/cost-monitoring">
              Consulta de custo{" "}
              <ArrowRight className="ml-2 h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link to="/admin/cost-impact">
              Impacto nas margens{" "}
              <ArrowRight className="ml-2 h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link to="/admin/vendas/sell-price-management/revisao-precos">
              Revisão de preços{" "}
              <ArrowRight className="ml-2 h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </Button>
        </nav>
      </header>
      <Suspense
        fallback={
          <div role="status" className="space-y-4">
            <p className="text-sm text-slate-500">
              Carregando o relatório salvo pelo job…
            </p>
            <div
              className="grid animate-pulse gap-3 sm:grid-cols-2 xl:grid-cols-4"
              aria-hidden="true"
            >
              {[1, 2, 3, 4].map((key) => (
                <div key={key} className="h-36 rounded-xl bg-slate-100" />
              ))}
            </div>
          </div>
        }
      >
        <Await
          resolve={data.payload}
          errorElement={
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 p-5"
            >
              <p className="font-medium text-red-900">
                Não foi possível carregar a revisão
              </p>
              <p className="mt-1 text-sm text-red-700">
                Atualize a página para tentar novamente.
              </p>
              <Button asChild variant="outline" size="sm" className="mt-3">
                <a href="/admin/weekly-cost-review">Tentar novamente</a>
              </Button>
            </div>
          }
        >
          {(snapshot) =>
            snapshot ? (
              <>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
                  <p className="font-medium text-slate-900">
                    Resultado salvo do job de cálculo
                  </p>
                  <p className="mt-1">
                    Salvo em{" "}
                    {new Date(snapshot.savedAt).toLocaleString("pt-BR", {
                      timeZone: "America/Sao_Paulo",
                    })}{" "}
                    · {snapshot.recalculation.updatedSheets} fichas/variações
                    recalculadas.
                  </p>
                  <p className="mt-1 text-xs">
                    Abrir ou atualizar esta página apenas consulta o resultado
                    salvo.
                  </p>
                  <p className="mt-2">
                    WhatsApp:{" "}
                    {
                      (
                        {
                          pending: "sem resultado de envio registrado",
                          disabled: "envio desativado nas configurações",
                          accepted:
                            "envio aceito pelo provedor; entrega não confirmada",
                          failed: "falha no envio; confira a execução do job",
                        } as const
                      )[snapshot.delivery.status]
                    }
                  </p>
                  {snapshot.delivery.status === "disabled" && (
                    <Link
                      to="/admin/administracao/settings"
                      className="mt-2 inline-block font-medium underline"
                    >
                      Configurar envio em Settings
                    </Link>
                  )}
                </div>
                {!snapshot.isCurrentPeriod && (
                  <p
                    role="status"
                    className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"
                  >
                    Este é o último relatório disponível, de uma semana
                    anterior. O resultado será atualizado quando o job gerar um
                    novo relatório.
                  </p>
                )}
                {snapshot.recalculation.failures.length > 0 && (
                  <div
                    role="alert"
                    className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"
                  >
                    <p className="font-medium">
                      Recálculo com {snapshot.recalculation.failures.length}{" "}
                      falha(s). Alguns custos podem estar desatualizados.
                    </p>
                    <ul className="mt-2 list-inside list-disc">
                      {snapshot.recalculation.failures.map((failure, index) => (
                        <li key={index}>{failure.step}</li>
                      ))}
                    </ul>
                  </div>
                )}
                <ReviewReport report={snapshot.report} />
              </>
            ) : (
              <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center">
                <FileText
                  className="mx-auto mb-3 h-8 w-8 text-slate-400"
                  aria-hidden="true"
                />
                <h2 className="font-semibold text-slate-900">
                  Nenhum resultado do job disponível
                </h2>
                <p className="mt-2 text-sm text-slate-500">
                  O relatório aparecerá aqui quando o job de cálculo concluir a
                  análise e salvar o resultado. Abrir esta página não executa o
                  job.
                </p>
              </div>
            )
          }
        </Await>
      </Suspense>
      <details className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-500">
        <summary className="cursor-pointer font-medium text-slate-700">
          Como os custos são comparados?
        </summary>
        <p className="mt-3 leading-relaxed">
          Usamos o último custo de compra válido antes do fechamento da semana,
          comparado ao custo conhecido no fechamento da semana anterior e na
          mesma data do mês anterior. Sem compras, o último custo é mantido e
          sua data é exibida. Sem histórico anterior, não calculamos um
          percentual. Unidades são normalizadas e variações permanecem
          separadas. Altas e quedas de pelo menos 5% em qualquer comparação
          pedem revisão; o indicador geral usa a maior variação absoluta.
        </p>
      </details>
    </div>
  );
}
