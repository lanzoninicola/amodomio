import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  error: new Error("Failed to fetch dynamically imported module"),
}));
vi.mock("@remix-run/react", () => ({
  Links: () => null,
  Scripts: () => null,
  useRouteError: () => state.error,
  useLocation: () => ({
    pathname: "/admin/stock-movements",
    search: "?itemId=ingredient",
  }),
  isRouteErrorResponse: () => false,
}));
vi.mock("~/components/ui/toaster", () => ({ Toaster: () => null }));
import { ErrorBoundary } from "./root";

afterEach(() => vi.restoreAllMocks());

it("offers a full page retry preserving the ingredient filter and exposes the actual error", () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  state.error = new Error("Failed to fetch dynamically imported module");
  const html = renderToStaticMarkup(createElement(ErrorBoundary));
  expect(html).toContain('href="/admin/stock-movements?itemId=ingredient"');
  expect(html).toContain("Tentar novamente");
  expect(html).toContain("Detalhes do erro");
  expect(html).toContain("Failed to fetch dynamically imported module");
  expect(html).toContain('href="/admin/weekly-cost-review"');
});

it("explains PostgreSQL pool connection timeouts without claiming an empty result", () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  state.error = new Error("timeout exceeded when trying to connect");
  const html = renderToStaticMarkup(createElement(ErrorBoundary));
  expect(html).toContain("Banco temporariamente indisponível");
  expect(html).toContain("timeout exceeded when trying to connect");
});
