import {
  isRouteErrorResponse,
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
  useLocation,
  useRouteError,
} from "@remix-run/react";
import type { LinksFunction, MetaFunction } from "@remix-run/node";
import { Toaster } from "~/components/ui/toaster";
import stylesheet from "~/tailwind.css?url";
import {
  getErrorMessage,
  isDatabaseConnectivityError,
} from "~/lib/errors/connectivity";

export const meta: MetaFunction = () => [
  { title: "Zeus | A Modo Mio" },
  { name: "robots", content: "noindex, nofollow" },
];

export const links: LinksFunction = () => [
  { rel: "stylesheet", href: stylesheet },
  {
    rel: "stylesheet",
    href: "https://fonts.googleapis.com/css2?family=Inter:wght@400;600;800&display=swap",
  },
];

export default function Zeus() {
  return (
    <html lang="pt-br">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width,initial-scale=1" />
        <Meta />
        <Links />
      </head>
      <body>
        <Outlet />
        <Toaster />
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export function ErrorBoundary() {
  const error = useRouteError();
  const location = useLocation();
  const isDbUnavailable = isDatabaseConnectivityError(error);
  const details = isRouteErrorResponse(error)
    ? `${error.status} ${error.statusText}`
    : getErrorMessage(error) || "Sem detalhes disponíveis.";
  console.error("[zeus] route error", error);
  return (
    <html lang="pt-br">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width,initial-scale=1" />
        <title>Erro | Zeus</title>
        <Links />
      </head>
      <body className="min-h-screen bg-slate-50 p-6 text-slate-900">
        <main className="mx-auto mt-8 max-w-xl space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <h1 className="text-xl font-semibold">
            {isDbUnavailable
              ? "Banco temporariamente indisponível"
              : "Não foi possível abrir esta página"}
          </h1>
          <p className="text-sm text-slate-600">
            {isDbUnavailable
              ? "A conexão com o banco falhou nesta tentativa. Tente carregar a página novamente."
              : "Tente carregar a página novamente. Se o erro continuar, abra os detalhes abaixo para identificar a causa."}
          </p>
          <div className="flex flex-wrap gap-3 text-sm">
            <a
              href={location.pathname + location.search}
              className="rounded-md bg-slate-900 px-4 py-2 font-medium text-white"
            >
              Tentar novamente
            </a>
            <a
              href="/admin/weekly-cost-review"
              className="rounded-md border border-slate-200 px-4 py-2"
            >
              Revisão semanal de custos
            </a>
            <a href="/admin" className="rounded-md px-4 py-2 underline">
              Voltar ao painel
            </a>
          </div>
          <details className="rounded-lg border border-slate-200 p-3 text-sm">
            <summary className="cursor-pointer font-medium">
              Detalhes do erro
            </summary>
            <pre className="mt-3 max-h-60 overflow-auto whitespace-pre-wrap break-words text-xs text-slate-600">
              {details}
            </pre>
          </details>
        </main>
        <Scripts />
      </body>
    </html>
  );
}
