import { beforeEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({
  auth: vi.fn(),
  snapshot: vi.fn(),
  byId: vi.fn(),
  history: vi.fn(),
}));
vi.mock("~/domain/auth/google.server", () => ({
  authenticator: { isAuthenticated: m.auth },
}));
vi.mock("~/domain/costs/weekly-cost-report-snapshot.server", () => ({
  loadLatestWeeklyCostReport: m.snapshot,
  loadWeeklyCostReportById: m.byId,
  loadWeeklyCostReportHistory: m.history,
}));
import React from "react";
import { renderToString } from "react-dom/server";
import { StaticRouter } from "react-router-dom/server";
import { loader, ReviewReport } from "./admin.weekly-cost-review";
const args = () => ({
  request: new Request("http://localhost/admin/weekly-cost-review"),
  params: {},
  context: {},
});
it("loads the snapshot linked to a specific job instead of a newer report", async () => {
  m.auth.mockResolvedValue({ id: "user" });
  m.byId.mockResolvedValue({ id: "saved-for-this-job" });
  const response = await loader({
    ...args(),
    request: new Request(
      "http://localhost/admin/weekly-cost-review?reportId=saved-for-this-job"
    ),
  });
  expect(await response.data.payload).toEqual({ id: "saved-for-this-job" });
  expect(m.byId).toHaveBeenCalledWith("saved-for-this-job");
  expect(m.snapshot).not.toHaveBeenCalled();
});
beforeEach(() => {
  vi.resetAllMocks();
});
it("checks authentication before reading the saved report", async () => {
  m.auth.mockResolvedValue(null);
  await expect(loader(args())).rejects.toMatchObject({ status: 302 });
  expect(m.snapshot).not.toHaveBeenCalled();
});
it("defers only the saved report query when opening the page", async () => {
  m.auth.mockResolvedValue({ id: "user" });
  const saved = { id: "snapshot", report: { items: [] } };
  m.snapshot.mockResolvedValue(saved);
  const response = await loader(args());
  expect(await response.data.payload).toEqual(saved);
  expect(m.snapshot).toHaveBeenCalledTimes(1);
});
it("does not generate a report when the job has never saved one", async () => {
  m.auth.mockResolvedValue({ id: "user" });
  m.snapshot.mockResolvedValue(null);
  const response = await loader(args());
  expect(await response.data.payload).toBeNull();
});

it("starts with rising ingredients and medium Cardápio products inside each card", () => {
  const price = (
    itemName: string,
    channelName: string,
    variationName: string
  ) => ({
    itemId: "pizza",
    itemName,
    channelName,
    variationName,
    currentPrice: 50,
    recommendedPrice: 55,
    marginPercent: 20,
    targetMarginPercent: 25,
    status: "ok",
  });
  const rows = [
    price("Pizza média", "Cardápio", "Tamanho Média"),
    price("Pizza família", "Cardápio", "Tamanho Família"),
    price("Pizza marketplace", "Aiqfome", "Tamanho Média"),
  ];
  const ingredient = (name: string, status: string) => ({
    itemId: name,
    variationId: "base",
    name,
    status,
    unit: "KG",
    recentAverage: 20,
    baselineAverage: 15,
    monthlyReferenceCost: 10,
    changePercent: 33,
    monthlyChangePercent: 100,
    weeklyStatus: "rise",
    monthlyStatus: "rise",
    recentSamples: 1,
    affectedSheets: [{ itemId: "pizza", id: "sheet", name: "Ficha antiga" }],
    affectedPrices: rows,
  });
  const report = {
    period: { start: "2026-12-21T03:00:00Z", end: "2026-12-28T03:00:00Z" },
    summary: { rises: 1, drops: 1, affectedSheets: 1, affectedProducts: 1 },
    excludedSamples: 0,
    items: [
      ingredient("Insumo em alta", "rise"),
      ingredient("Insumo em queda", "drop"),
    ],
    priceReviews: rows,
  };
  const html = renderToString(
    <StaticRouter location="/admin/weekly-cost-review">
      <ReviewReport report={report as never} />
    </StaticRouter>
  );
  expect(html).toContain("Insumo em alta");
  expect(html).not.toContain("Insumo em queda");
  expect(html).toContain("Pizza média");
  expect(html).not.toContain("Pizza família");
  expect(html).not.toContain("Pizza marketplace");
  expect(html).toContain("Itens vendidos afetados");
  expect(html).toContain("Impacto nas vendas");
  expect(html).toContain("Itens afetados");
  expect(html).toContain("Abaixo da meta");
  expect(html).toContain("Ajuste de preço");
  expect(html).toContain("Venda atual");
  expect(html).toContain("Sugerido");
  expect(html).not.toContain("Fichas potencialmente afetadas (");
  expect(html).not.toContain("Preços de venda para revisar");
});
