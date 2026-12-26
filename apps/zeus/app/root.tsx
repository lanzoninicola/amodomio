import { Links, Meta, Outlet, Scripts, ScrollRestoration, useRouteError } from "@remix-run/react";
import type { LinksFunction, MetaFunction } from "@remix-run/node";
import { Toaster } from "~/components/ui/toaster";
import stylesheet from "~/tailwind.css?url";

export const meta: MetaFunction = () => [
  { title: "Zeus | A Modo Mio" },
  { name: "robots", content: "noindex, nofollow" },
];

export const links: LinksFunction = () => [
  { rel: "stylesheet", href: stylesheet },
  { rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=Inter:wght@400;600;800&display=swap" },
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
  console.error("[zeus] route error", error);
  return (
    <html lang="pt-br">
      <head><meta charSet="utf-8" /><Meta /><Links /></head>
      <body className="p-6">
        <h1 className="text-xl font-semibold">Não foi possível abrir esta página</h1>
        <a href="/admin" className="underline">Voltar ao painel</a>
        <Scripts />
      </body>
    </html>
  );
}
