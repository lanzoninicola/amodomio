import { expect, it } from "vitest";
import type { loadWeeklyCostReview } from "./weekly-cost-review.server";
import { formatWeeklyCostHtml } from "./weekly-cost-html.server";
function report() {
  return {
    period: {
      start: new Date("2026-12-21T03:00:00Z"),
      end: new Date("2026-12-28T03:00:00Z"),
    },
    generatedAt: "2026-12-28T12:00:00Z",
    thresholdPercent: 5,
    excludedSamples: 0,
    summary: { rises: 1, drops: 0, affectedSheets: 1, affectedProducts: 1 },
    priceReviews: [
      {
        itemId: "pizza",
        itemName: "Pizza",
        variationName: "Grande",
        channelName: "Cardápio",
        currentPrice: 50,
        currentCost: 20,
        recommendedPrice: 55,
        marginPercent: 20,
        targetMarginPercent: 25,
        status: "review",
      },
    ],
    items: [
      {
        name: "Chocolate",
        status: "rise",
        recentAverage: 45.925,
        unit: "KG",
        baselineAverage: 40,
        monthlyReferenceCost: null,
        changePercent: 14.81,
        monthlyChangePercent: null,
        lastPurchaseAt: "2026-12-01T12:00:00Z",
        previousWeekPurchaseAt: null,
        previousMonthPurchaseAt: null,
        recentSamples: 0,
        carriedForward: true,
        affectedSheets: [{ name: "Ficha Pizza", itemId: "pizza" }],
      },
    ],
  } as unknown as Awaited<ReturnType<typeof loadWeeklyCostReview>>;
}
it("builds a standalone mobile HTML report with prices, references and warnings", () => {
  const html = formatWeeklyCostHtml(report(), 12, [
    { step: "Ficha incompleta" },
  ]);
  expect(html).toContain('name="viewport"');
  expect(html).toContain('lang="pt-BR"');
  expect(html).toContain("Grande · Cardápio");
  expect(html).toContain("Semana anterior");
  expect(html).toContain("Mês anterior");
  expect(html).toContain("Sem base");
  expect(html).toContain("Compra em 01/12/2026");
  expect(html).toContain("Custo mantido da última compra válida");
  expect(html).toContain("Ficha incompleta");
  expect(html).toContain("12 fichas/variações recalculadas");
  expect(html).not.toMatch(/<(script|link|iframe)\b|https?:\/\//);
});
it("escapes untrusted item, price, sheet and failure names", () => {
  const data = report();
  const hostile =
    '<img src=x onerror="alert(1)"> & </style><script>alert(1)</script>';
  data.items[0].name = hostile;
  data.items[0].affectedSheets[0].name = hostile;
  data.priceReviews[0].itemName = hostile;
  const html = formatWeeklyCostHtml(data, 1, [{ step: hostile }]);
  expect(html).not.toContain(hostile);
  expect(html).not.toContain("<script>");
  expect(html).not.toContain("<img");
  expect(html).toContain("&lt;img");
  expect(html).toContain("&amp;");
});
it("includes an explicit empty result when no published products require review", () => {
  const data = report();
  data.items = [];
  data.priceReviews = [];
  const html = formatWeeklyCostHtml(data, 0);
  expect(html).not.toContain("Preços de venda para revisar (");
  expect(html).toContain("Nenhuma variação relevante de custo");
});

it("defaults to rise, Cardápio and Médio with offline filter controls", () => {
  const html = formatWeeklyCostHtml(report(), 12);
  for (const label of ["Revisar alta", "Cardápio", "Médio"]) {
    const id = html.match(
      new RegExp(`<label for="([^"]+)">${label}</label>`)
    )?.[1];
    expect(id).toBeTruthy();
    expect(html).toContain(`id="${id}" checked`);
  }
  expect(html).toContain('class="card ingredient"');
  expect(html).toContain('class="product-row"');
  expect(html).toContain("Itens vendidos afetados");
  expect(html).toContain("Impacto nas vendas");
  expect(html).toContain('class="mini-summary"');
  expect(html).toContain("Abaixo da meta");
  expect(html).toContain("Ajuste de preço");
  expect(html).not.toContain("Fichas potencialmente afetadas (");
  expect(html).not.toMatch(/<(script|select)\b/);
});
