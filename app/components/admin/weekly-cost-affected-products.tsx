import { ArrowDown, Package } from "lucide-react";
import {
  summarizeWeeklyAffectedProducts,
  type WeeklyCostPrice,
} from "~/domain/costs/weekly-cost-presentation";

const money = (value: number | null) =>
  value == null
    ? "—"
    : value.toLocaleString("pt-BR", {
        style: "currency",
        currency: "BRL",
        maximumFractionDigits: 2,
      });

export function WeeklyCostAffectedProducts({
  prices,
  ingredientName,
}: {
  prices: WeeklyCostPrice[];
  ingredientName: string;
}) {
  const summary = summarizeWeeklyAffectedProducts(prices);
  return (
    <section className="mt-5 rounded-xl border border-slate-200 bg-slate-50/70 p-3 sm:p-4">
      <div className="mb-3 flex items-start gap-2.5">
        <span className="rounded-lg border border-slate-200 bg-white p-2 text-slate-500">
          <Package className="h-4 w-4" aria-hidden="true" />
        </span>
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Impacto nas vendas
          </p>
          <h3 className="mt-0.5 text-sm font-semibold text-slate-900">
            Itens vendidos afetados
          </h3>
        </div>
      </div>
      <dl className="mb-3 grid grid-cols-3 gap-2">
        {[
          {
            label: "Itens afetados",
            value: summary.products,
            color: "text-slate-900",
          },
          {
            label: "Abaixo da meta",
            value: summary.belowTarget,
            color: summary.belowTarget ? "text-amber-700" : "text-slate-900",
          },
          {
            label: "Ajuste de preço",
            value: summary.priceChanges,
            color: "text-blue-700",
          },
        ].map((metric) => (
          <div
            key={metric.label}
            className="min-w-0 rounded-lg border border-slate-200 bg-white px-2.5 py-2"
          >
            <dt className="text-[10px] leading-4 text-slate-500 sm:text-xs">
              {metric.label}
            </dt>
            <dd
              className={`mt-1 text-xl font-semibold tabular-nums ${metric.color}`}
            >
              {metric.value}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mb-3 text-[11px] text-slate-500">
        {prices.length} combinações de tamanho e canal no filtro atual.
      </p>
      {prices.length ? (
        <>
          <div
            role="region"
            aria-label={`Itens vendidos afetados por ${ingredientName}`}
            tabIndex={prices.length > 2 ? 0 : undefined}
            className="grid max-h-[452px] auto-rows-[220px] gap-3 overflow-y-auto overscroll-contain pr-1 [scrollbar-gutter:stable] [scrollbar-width:thin] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:max-h-[356px] sm:auto-rows-[172px]"
          >
            {prices.map((row, index) => {
              const below =
                row.marginPercent != null &&
                row.marginPercent < row.targetMarginPercent;
              return (
                <article
                  key={`${row.itemId}:${row.variationName}:${row.channelName}:${index}`}
                  className="flex min-w-0 flex-col justify-between rounded-lg border border-slate-200 bg-white p-3"
                >
                  <div>
                    <h4
                      className="line-clamp-2 text-sm font-semibold leading-5 text-slate-900"
                      title={row.itemName}
                    >
                      {row.itemName}
                    </h4>
                    <p
                      className="mt-1 truncate text-[11px] text-slate-500"
                      title={`${row.variationName} · ${row.channelName}`}
                    >
                      {row.variationName} · {row.channelName}
                    </p>
                  </div>
                  <dl className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <div className="rounded-md px-2 py-1.5">
                      <dt className="text-[10px] text-slate-500">
                        Venda atual
                      </dt>
                      <dd className="mt-1 break-words text-sm tabular-nums text-slate-600">
                        {money(row.currentPrice)}
                      </dd>
                    </div>
                    <div className="rounded-md bg-blue-50 px-2 py-1.5">
                      <dt className="text-[10px] font-medium text-blue-700">
                        Sugerido
                      </dt>
                      <dd className="mt-1 break-words text-sm font-bold tabular-nums text-blue-950">
                        {money(row.recommendedPrice)}
                      </dd>
                    </div>
                    <div
                      className={`rounded-md px-2 py-1.5 ${
                        below ? "bg-amber-50" : ""
                      }`}
                    >
                      <dt className="text-[10px] text-slate-500">Margem</dt>
                      <dd
                        className={`mt-1 text-sm font-semibold tabular-nums ${
                          row.marginPercent == null
                            ? "text-slate-500"
                            : below
                            ? "text-amber-800"
                            : "text-emerald-700"
                        }`}
                      >
                        {row.marginPercent == null
                          ? "Sem dados"
                          : `${row.marginPercent.toFixed(2)}%`}
                      </dd>
                    </div>
                    <div className="rounded-md px-2 py-1.5">
                      <dt className="text-[10px] text-slate-500">Meta</dt>
                      <dd className="mt-1 text-sm tabular-nums text-slate-600">
                        {row.targetMarginPercent}%
                      </dd>
                    </div>
                  </dl>
                </article>
              );
            })}
          </div>
          {prices.length > 2 ? (
            <p className="mt-3 flex items-center justify-center gap-1 text-[11px] text-slate-500">
              <ArrowDown className="h-3 w-3" aria-hidden="true" />
              Role para ver os demais · até 2 por vez
            </p>
          ) : null}
        </>
      ) : (
        <p className="rounded-lg border border-dashed border-slate-200 bg-white p-4 text-xs text-slate-500">
          Nenhum item vendido afetado neste canal e tamanho. Altere os filtros
          para consultar outras opções.
        </p>
      )}
    </section>
  );
}
