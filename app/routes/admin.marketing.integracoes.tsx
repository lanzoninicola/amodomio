import { json, type LoaderFunctionArgs } from "@remix-run/node";
import { Link, NavLink, Outlet } from "@remix-run/react";
import { Plug } from "lucide-react";
import { requireSocialAdmin } from "~/domain/social-publication/social-auth.server";
import { INTEGRATION_PAGES } from "~/domain/social-publication/channel-integrations.shared";

export async function loader({ request }: LoaderFunctionArgs) {
  await requireSocialAdmin(request);
  return json({}, { headers: { "Cache-Control": "no-store" } });
}
export const meta = () => [{ title: "Integrações | Marketing" }];

export default function IntegrationsLayout() {
  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 p-4 md:p-8">
      <header className="space-y-4 border-b pb-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
              <Plug className="h-6 w-6" />
              Integrações
            </h1>
            <p className="text-sm text-slate-500">
              Conexões, configurações e permissões dos canais de marketing.
            </p>
          </div>
          <Link
            to="/admin/marketing/publicacoes"
            className="inline-flex min-h-11 items-center text-sm font-medium underline"
          >
            Abrir publicações
          </Link>
        </div>
        <nav
          aria-label="Integrações de marketing"
          className="flex gap-2 overflow-x-auto pb-1"
        >
          {[
            { path: "/admin/marketing/integracoes", title: "Visão geral" },
            ...INTEGRATION_PAGES,
          ].map((page) => (
            <NavLink
              key={page.path}
              to={page.path}
              end={page.path === "/admin/marketing/integracoes"}
              className={({ isActive }) =>
                `inline-flex min-h-11 shrink-0 items-center rounded-full px-4 text-sm font-medium ${
                  isActive
                    ? "bg-black text-white"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`
              }
            >
              {page.title}
            </NavLink>
          ))}
        </nav>
      </header>
      <Outlet />
    </div>
  );
}
