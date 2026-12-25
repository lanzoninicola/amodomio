import { defer, redirect, type LoaderFunctionArgs } from "@remix-run/node";
import { Await, Link, useLoaderData } from "@remix-run/react";
import { Suspense } from "react";
import { loadWeeklyCostReview } from "~/domain/costs/weekly-cost-review.server";

import { authenticator } from "~/domain/auth/google.server";

export async function loader({ request }: LoaderFunctionArgs) {
  if (!(await authenticator.isAuthenticated(request))) throw redirect("/login");
  return defer(
    { payload: loadWeeklyCostReview() },
    { headers: { "Cache-Control": "no-store" } }
  );
}
const money = (value: number | null) =>
  value == null
    ? "—"
    : value.toLocaleString("pt-BR", {
        style: "currency",
        currency: "BRL",
        maximumFractionDigits: 4,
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
  "no-purchases": "Sem compras na semana",
};

export default function WeeklyCostReview() {
  const data = useLoaderData<typeof loader>();
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-5 px-4 py-8">
      <h1 className="text-2xl font-semibold">Revisão semanal de custos</h1>
      <p className="text-sm text-slate-600">
        Compras importadas da última semana completa, de segunda a domingo,
        comparadas aos 28 dias anteriores. Médias simples por registro, na
        unidade de consumo e separadas por variação. Altas e quedas de pelo
        menos 5% pedem revisão.
      </p>
      <div className="flex flex-wrap gap-4 text-sm underline">
        <Link to="/admin/cost-monitoring">Consulta de custo</Link>
        <Link to="/admin/cost-impact">Impacto nas margens</Link>
        <Link to="/admin/vendas/sell-price-management/revisao-precos">
          Revisão de preços de venda
        </Link>
      </div>
      <Suspense
        fallback={<p role="status">Analisando compras e fichas afetadas…</p>}
      >
        <Await
          resolve={data.payload}
          errorElement={
            <p role="alert">
              Não foi possível carregar a revisão. Atualize a página para tentar
              novamente.
            </p>
          }
        >
          {(report) => (
            <>
              <p className="text-sm">
                Semana: {date(report.period.start)} a{" "}
                {date(new Date(+new Date(report.period.end) - 1))} ·{" "}
                {report.summary.rises} altas · {report.summary.drops} quedas ·{" "}
                {report.summary.affectedSheets} fichas ·{" "}
                {report.summary.affectedProducts} produtos potencialmente
                afetados
              </p>
              <p className="text-sm text-slate-600">
                As fichas vinculadas devem ser conferidas antes da revisão de
                margem e preço por tamanho e canal. Os vínculos indicam impacto
                potencial; esta análise não recalcula custos nem altera preços.
              </p>
              {report.excludedSamples > 0 && (
                <p className="text-sm text-amber-800">
                  {report.excludedSamples} registros excluídos por custo
                  inválido, unidade sem conversão ou indicação de exclusão das
                  métricas.
                </p>
              )}
              {report.priceReviews.length > 0 && (
                <section className="space-y-3 rounded-xl border p-4">
                  <h2 className="font-semibold">
                    Preços de venda para revisar
                  </h2>
                  <p className="text-sm text-slate-600">
                    Valores calculados com as fichas e configurações atuais, por
                    variação e canal. Confira as sugestões antes de aplicar.
                  </p>
                  {report.priceReviews
                    .filter((row) => row.status !== "ok")
                    .map((row, index) => (
                      <div
                        key={`${row.itemId}:${row.variationName}:${row.channelName}:${index}`}
                        className="border-t pt-2 text-sm"
                      >
                        <p className="font-medium">
                          {row.itemName} · {row.variationName} ·{" "}
                          {row.channelName}
                        </p>
                        <p>
                          Venda: {money(row.currentPrice)} · Sugerido:{" "}
                          {money(row.recommendedPrice)} · Margem:{" "}
                          {row.marginPercent == null
                            ? "sem dados"
                            : `${row.marginPercent.toFixed(2)}%`}{" "}
                          · Meta: {row.targetMarginPercent}%
                        </p>
                      </div>
                    ))}
                </section>
              )}
              {!report.items.length && (
                <p>
                  Nenhuma compra de insumo encontrada no período de análise.
                </p>
              )}
              <div className="flex flex-col gap-3">
                {report.items.map((item) => (
                  <article
                    key={`${item.itemId}:${item.variationId}`}
                    className="rounded-xl border p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Link
                        className="font-semibold underline"
                        to={`/admin/cost-monitoring?itemId=${encodeURIComponent(
                          item.itemId
                        )}`}
                      >
                        {item.name}
                      </Link>
                      <span
                        className={
                          item.status === "rise"
                            ? "font-medium text-red-700"
                            : "font-medium text-slate-700"
                        }
                      >
                        {labels[item.status]}{" "}
                        {item.changePercent == null
                          ? ""
                          : `(${
                              item.changePercent > 0 ? "+" : ""
                            }${item.changePercent.toFixed(2)}%)`}
                      </span>
                    </div>
                    <p className="mt-2 text-sm">
                      Base anterior: {money(item.baselineAverage)} · Semana:{" "}
                      {money(item.recentAverage)} /{" "}
                      {item.unit || "unidade não definida"}
                    </p>
                    <p className="text-xs text-slate-500">
                      {item.baselineSamples} registros anteriores ·{" "}
                      {item.recentSamples} na semana · Variação{" "}
                      {item.variationId}
                    </p>
                    {item.affectedSheets.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-3 text-sm">
                        {item.affectedSheets.map((sheet) => (
                          <Link
                            key={sheet.id}
                            className="underline"
                            to={`/admin/item-cost-sheets/${sheet.id}/custos`}
                          >
                            {sheet.name || "Abrir ficha"}
                          </Link>
                        ))}
                      </div>
                    )}
                    {(item.status === "rise" || item.status === "drop") &&
                      !item.affectedSheets.length && (
                        <p className="mt-2 text-sm text-slate-500">
                          Nenhuma ficha vinculada encontrada. Confira o cadastro
                          e os vínculos deste insumo.
                        </p>
                      )}
                  </article>
                ))}
              </div>
            </>
          )}
        </Await>
      </Suspense>
    </div>
  );
}
