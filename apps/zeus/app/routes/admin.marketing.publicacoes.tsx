import type { MetaFunction } from "@remix-run/node";
import { Link, NavLink, Outlet } from "@remix-run/react";
import { ChevronLeft, PlusCircle } from "lucide-react";
import Container from "~/components/layout/container/container";

export const meta: MetaFunction = () => [{ title: "Publicações | Marketing" }];

export default function AdminMarketingContentPostsLayout() {
  return (
    <Container fullWidth className="px-3 sm:px-4">
      <div className="flex min-w-0 flex-col gap-5 sm:gap-6">
        <section className="space-y-4 border-b border-slate-200/80 pb-4 sm:space-y-5 sm:pb-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm">
              <Link
                to="/admin/marketing/publicacoes"
                className="inline-flex items-center gap-1.5 font-semibold text-slate-700 hover:text-slate-950"
              >
                <span className="flex size-5 items-center justify-center rounded-full border border-slate-200 text-slate-500">
                  <ChevronLeft size={12} />
                </span>
                voltar
              </Link>
              <span className="text-slate-300">/</span>
              <span className="font-medium text-slate-900">marketing</span>
              <span className="hidden text-slate-300 sm:inline">/</span>
              <span className="hidden font-medium text-slate-900 sm:inline">
                publicações
              </span>
            </div>

            <Link
              to="new"
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-black px-4 text-sm font-semibold text-white transition hover:bg-blue-500 sm:h-9 sm:w-auto"
            >
              <PlusCircle size={15} />
              Nova publicação
            </Link>
          </div>

          <div className="space-y-1">
            <h1 className="text-xl font-semibold tracking-tight text-slate-950 sm:text-2xl">
              Publicações
            </h1>
            <p className="text-sm text-slate-500">
              Crie o conteúdo uma vez e distribua para WhatsApp, Instagram,
              TikTok, Google Meu Negócio, YouTube e cardápio.
            </p>
          </div>
        </section>

        <nav
          aria-label="Publicações"
          className="flex gap-2 border-b border-slate-200 pb-3"
        >
          {[
            {
              to: "/admin/marketing/publicacoes",
              label: "Publicações",
              end: true,
            },
            {
              to: "/admin/marketing/integracoes",
              label: "Integrações",
              end: false,
            },
          ].map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `inline-flex min-h-11 items-center rounded-full px-5 text-sm font-semibold ${
                  isActive
                    ? "bg-black text-white"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
        <Outlet />
      </div>
    </Container>
  );
}
