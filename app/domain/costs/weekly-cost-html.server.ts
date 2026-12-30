import {
  DEFAULT_WEEKLY_COST_FILTERS,
  weeklyCostPriceOptions,
  weeklyCostPriceKeys,
  weeklyCostAffectedPrices,
  filterWeeklyCostPrices,
  summarizeWeeklyAffectedProducts,
} from "./weekly-cost-presentation";
import type { loadWeeklyCostReview } from "./weekly-cost-review.server";

type Report = Awaited<ReturnType<typeof loadWeeklyCostReview>>;
const escape = (value: unknown) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (char) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      }[char]!)
  );
const money = (value: number | null | undefined) =>
  value == null
    ? "—"
    : value.toLocaleString("pt-BR", {
        style: "currency",
        currency: "BRL",
        maximumFractionDigits: 4,
      });
const percent = (value: number | null | undefined) =>
  value == null ? "Sem base" : `${value.toFixed(2)}%`;
const date = (value: Date | string | null | undefined) =>
  value
    ? new Date(value).toLocaleDateString("pt-BR", {
        timeZone: "America/Sao_Paulo",
      })
    : "Sem data";
const metric = (label: string, value: string, note = "") =>
  `<div><dt>${escape(label)}</dt><dd>${escape(value)}</dd>${
    note ? `<p class="muted">${escape(note)}</p>` : ""
  }</div>`;

// Standalone document: no login, network requests, scripts or external assets.
// All business data is escaped before entering the HTML.
export function formatWeeklyCostHtml(
  report: Report,
  recalculatedSheets: number,
  failures: { step: string }[] = []
) {
  const priceOptions = weeklyCostPriceOptions(report.priceReviews ?? []);
  const groups = [
    {
      name: "status",
      label: "Situação",
      selected: DEFAULT_WEEKLY_COST_FILTERS.status,
      options: [
        { value: "all", label: "Todos" },
        { value: "rise", label: "Revisar alta" },
        { value: "drop", label: "Revisar queda" },
      ],
    },
    {
      name: "channel",
      label: "Canal de venda",
      selected: DEFAULT_WEEKLY_COST_FILTERS.channel,
      options: [
        { value: "all", label: "Todos os canais" },
        ...priceOptions.channels,
      ],
    },
    {
      name: "size",
      label: "Tamanho",
      selected: DEFAULT_WEEKLY_COST_FILTERS.size,
      options: [
        { value: "all", label: "Todos os tamanhos" },
        ...priceOptions.sizes,
      ],
    },
  ];
  const token = (name: string, value: string) =>
    `${name}-${groups
      .find((group) => group.name === name)!
      .options.findIndex((option) => option.value === value)}`;
  const filterInputs = groups
    .map((group) =>
      group.options
        .map(
          (option) =>
            `<input class="filter-input" type="radio" name="weekly-${
              group.name
            }" id="weekly-${token(group.name, option.value)}"${
              option.value === group.selected ? " checked" : ""
            }>`
        )
        .join("")
    )
    .join("");
  const filterControls = `<div class="filter-controls">${groups
    .map(
      (group) =>
        `<fieldset><legend>${group.label}</legend>${group.options
          .map(
            (option) =>
              `<label for="weekly-${token(group.name, option.value)}">${escape(
                option.label
              )}</label>`
          )
          .join("")}</fieldset>`
    )
    .join(
      ""
    )}<p class="muted">Filtros aplicados aos itens vendidos dentro de cada insumo. Se nenhum item aparecer, altere o canal ou tamanho.</p></div>`;
  const filterStyles = groups
    .map((group) =>
      group.options
        .map((option) => {
          const id = token(group.name, option.value);
          const target =
            group.name === "status" ? ".ingredient" : ".product-row";
          return (
            `#weekly-${id}:checked~.filter-controls label[for="weekly-${id}"]{background:#0f172a;color:white;border-color:#0f172a}
` +
            (group.name === "status"
              ? ""
              : `#weekly-${id}:checked~.ingredient-list .product-summary:not([data-summary-${group.name}="${id}"]){display:none}`) +
            (option.value === "all"
              ? ""
              : `#weekly-${id}:checked~.ingredient-list ${target}:not([data-${group.name}="${id}"]){display:none}`)
          );
        })
        .join("\n")
    )
    .join("\n");
  const productSummary = (
    prices: Parameters<typeof summarizeWeeklyAffectedProducts>[0]
  ) =>
    groups
      .find((group) => group.name === "channel")!
      .options.map((channel) =>
        groups
          .find((group) => group.name === "size")!
          .options.map((size) => {
            const rows = filterWeeklyCostPrices(
              prices,
              channel.value,
              size.value
            );
            const summary = summarizeWeeklyAffectedProducts(rows);
            return `<div class="product-summary" data-summary-channel="${token(
              "channel",
              channel.value
            )}" data-summary-size="${token(
              "size",
              size.value
            )}"><dl class="mini-summary">${[
              ["Itens afetados", summary.products],
              ["Abaixo da meta", summary.belowTarget],
              ["Ajuste de preço", summary.priceChanges],
            ]
              .map(
                ([label, count]) =>
                  `<div>${metric(String(label), String(count))}</div>`
              )
              .join("")}</dl><p class="muted">${
              rows.length
            } combinações no filtro atual.${
              rows.length > 2 ? " Role para ver os demais · até 2 por vez." : ""
            }</p></div>`;
          })
          .join("")
      )
      .join("");
  return `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>Amodomio — Revisão semanal de custos</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f8fafc;color:#0f172a;font:16px/1.55 system-ui,-apple-system,sans-serif}main{max-width:1100px;margin:auto;padding:24px 16px 48px}h1{font-size:28px;line-height:1.2}h2{font-size:21px;margin-top:30px}h3{font-size:17px;margin:0 0 12px;overflow-wrap:anywhere}.eyebrow{font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:#64748b}.muted,dt{font-size:13px;color:#64748b}p{margin:6px 0}dl{margin:0}dd{margin:3px 0 0;font-weight:650;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}.grid{display:grid;gap:12px}.summary{grid-template-columns:repeat(2,minmax(0,1fr));margin:22px 0}.card{background:white;border:1px solid #dbe4f0;border-radius:14px;padding:18px;min-width:0;margin:12px 0}.summary .card{margin:0}.summary dd{font-size:26px}.values{background:#f8fafc;border-radius:10px;padding:14px;grid-template-columns:repeat(auto-fit,minmax(min(100%,160px),1fr))}.prices{grid-template-columns:repeat(2,minmax(0,1fr));margin-top:14px}.badge{display:inline-block;font-size:12px;border-radius:999px;padding:3px 9px;margin-bottom:12px}.rise{color:#b91c1c;background:#fef2f2}.drop{color:#047857;background:#ecfdf5}.notice{background:#fffbeb;border:1px solid #fde68a;border-radius:10px;padding:14px;margin:16px 0;color:#92400e}.products{border-top:1px solid #f1f5f9;margin-top:14px;padding-top:12px;overflow-wrap:anywhere}footer{margin-top:28px;padding-top:16px;border-top:1px solid #e2e8f0}@media(min-width:700px){.summary{grid-template-columns:repeat(4,minmax(0,1fr))}.prices{grid-template-columns:repeat(4,minmax(0,1fr))}}@media print{body{background:white}.card{break-inside:avoid}}
.filter-input{position:absolute;width:1px;height:1px;opacity:0}.filter-controls{background:white;border:1px solid #dbe4f0;border-radius:14px;padding:16px;margin:18px 0}.filter-controls fieldset{border:0;padding:0;margin:0 0 12px}.filter-controls legend{font-size:13px;font-weight:600;margin-bottom:8px}.filter-controls label{display:inline-block;padding:7px 11px;margin:0 6px 7px 0;border:1px solid #cbd5e1;border-radius:8px;cursor:pointer;font-size:14px}.filter-input:focus-visible~.filter-controls{outline:2px solid #64748b}.product-row{padding:14px 0;border-bottom:1px solid #f1f5f9}.product-name{font-weight:600}.products h4{font-size:15px;margin:0 0 8px}
.products{background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:14px;margin-top:18px}.products .eyebrow{font-size:10px;font-weight:600;margin:0}.products h4{font-size:15px;margin:3px 0 12px}.mini-summary{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-bottom:10px}.mini-summary>div{background:white;border:1px solid #e2e8f0;border-radius:9px;padding:10px;min-width:0}.mini-summary dt{font-size:11px}.mini-summary dd{font-size:22px}.mini-summary>div:last-child dd{color:#1d4ed8}.product-list{display:grid;grid-auto-rows:220px;gap:12px;max-height:452px;overflow-y:auto;overscroll-behavior:contain;scrollbar-gutter:stable;scrollbar-width:thin;margin-top:12px;padding-right:4px}.product-row{display:flex;flex-direction:column;justify-content:space-between;min-width:0;background:white;border:1px solid #e2e8f0;border-radius:9px;padding:12px}.product-row .product-name{font-size:14px;line-height:20px;font-weight:650;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}.product-row .prices{gap:8px;margin-top:12px}.product-row .prices>div{padding:6px 8px;border-radius:6px;min-width:0}.product-row .prices dt{font-size:10px}.product-row .prices dd{font-size:14px}.product-row .suggested{background:#eff6ff}.product-row .suggested dd{font-weight:750;color:#172554}.product-row .below-target{background:#fffbeb}.product-row .below-target dd{color:#92400e}.product-row .above-target dd{color:#047857}@media(min-width:640px){.product-list{grid-auto-rows:172px;max-height:356px}.product-row .prices{grid-template-columns:repeat(4,minmax(0,1fr))}}@media print{.product-list{display:block;max-height:none;overflow:visible}.product-row{margin-bottom:12px}}
${filterStyles}
</style></head><body><main>
<header><p class="eyebrow">Amodomio · Gestão de custos</p><h1>Revisão semanal de custos</h1>
<p>Semana de <strong>${escape(date(report.period.start))} a ${escape(
    date(new Date(+new Date(report.period.end) - 1))
  )}</strong></p>
<p class="muted">Gerado em ${escape(date(report.generatedAt))} · ${escape(
    recalculatedSheets
  )} fichas/variações recalculadas.</p></header>
<dl class="grid summary">${[
    ["Insumos em alta", report.summary.rises],
    ["Insumos em queda", report.summary.drops],
    ["Fichas afetadas", report.summary.affectedSheets],
    ["Produtos afetados", report.summary.affectedProducts ?? 0],
  ]
    .map(
      ([label, value]) =>
        `<div class="card">${metric(String(label), String(value))}</div>`
    )
    .join("")}</dl>
${
  failures.length
    ? `<aside class="notice"><strong>Atenção: ${
        failures.length
      } falha(s) no recálculo.</strong><p>Alguns custos podem estar desatualizados.</p><ul>${failures
        .map((failure) => `<li>${escape(failure.step)}</li>`)
        .join("")}</ul></aside>`
    : ""
}
<section aria-labelledby="ingredients"><h2 id="ingredients">Comparação por insumo (${
    report.items.length
  })</h2>
<p class="muted">Altas e quedas de pelo menos ${escape(
    report.thresholdPercent ?? 5
  )}% com impacto em fichas ativas de produtos publicados.</p>
${filterInputs}${filterControls}<div class="ingredient-list">
${
  report.items.length
    ? report.items
        .map(
          (item) => `<article class="card ingredient" data-status="${token(
            "status",
            item.status
          )}"><h3>${escape(item.name)}</h3>
<span class="badge ${item.status === "drop" ? "drop" : "rise"}">${
            item.status === "drop" ? "Revisar queda" : "Revisar alta"
          }</span>
<dl class="grid values">${[
            metric(
              "Último custo conhecido",
              `${money(item.recentAverage)} / ${item.unit}`,
              `Compra em ${date(item.lastPurchaseAt)}`
            ),
            metric(
              "Semana anterior",
              money(item.baselineAverage),
              `${percent(item.changePercent)} · Compra em ${date(
                item.previousWeekPurchaseAt
              )}`
            ),
            metric(
              "Mês anterior",
              money(item.monthlyReferenceCost),
              `${percent(item.monthlyChangePercent)} · Compra em ${date(
                item.previousMonthPurchaseAt
              )}`
            ),
          ].join("")}</dl>
<p class="muted">${escape(item.recentSamples ?? 0)} compra(s) na semana.</p>
${
  item.carriedForward
    ? '<p class="notice">Sem compras nesta semana. Custo mantido da última compra válida, sem estimar um valor novo.</p>'
    : ""
}
<div class="products"><p class="eyebrow">Impacto nas vendas</p><h4>Itens vendidos afetados</h4>${productSummary(
            weeklyCostAffectedPrices(item, report.priceReviews ?? [])
          )}<div class="product-list" role="region" aria-label="Itens vendidos afetados" tabindex="0">${weeklyCostAffectedPrices(
            item,
            report.priceReviews ?? []
          )
            .map((row) => {
              const keys = weeklyCostPriceKeys(row);
              return `<div class="product-row" data-channel="${token(
                "channel",
                keys.channel
              )}" data-size="${token(
                "size",
                keys.size
              )}"><div><p class="product-name" title="${escape(
                row.itemName
              )}">${escape(row.itemName)}</p><p class="muted">${escape(
                row.variationName
              )} · ${escape(
                row.channelName
              )}</p></div><dl class="grid prices">${[
                metric("Venda atual", money(row.currentPrice)),
                `<div class="suggested"><dt>Sugerido</dt><dd>${escape(
                  money(row.recommendedPrice)
                )}</dd></div>`,
                `<div class="${
                  row.marginPercent != null &&
                  row.marginPercent < row.targetMarginPercent
                    ? "below-target"
                    : row.marginPercent == null
                    ? ""
                    : "above-target"
                }"><dt>Margem</dt><dd>${escape(
                  percent(row.marginPercent)
                )}</dd></div>`,
                metric("Meta", percent(row.targetMarginPercent)),
              ].join("")}</dl></div>`;
            })
            .join(
              ""
            )}</div><p class="muted">Se nenhum item aparecer, altere o canal ou tamanho.</p></div></article>`
        )
        .join("")
    : '<p class="card">Nenhuma variação relevante de custo com impacto em produtos publicados.</p>'
}</div></section>
<footer class="muted"><p>Fonte: histórico de compras importadas do Amodomio. Custos inválidos, unidades sem conversão e exclusões das métricas são desconsiderados (${escape(
    report.excludedSamples
  )} registros).</p><p>Último custo válido conhecido antes do fechamento semanal, comparado com a semana e o mês anteriores. Sem novas compras, mantém-se o último custo e sua data.</p><p>Vínculos indicam impacto potencial. Sugestões de preço exigem revisão; nenhuma alteração automática de venda.</p></footer>
</main></body></html>`;
}
