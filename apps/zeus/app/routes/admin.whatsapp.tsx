import { json, redirect, type LoaderFunctionArgs } from "@remix-run/node";
import { Link, NavLink, Outlet, useLoaderData } from "@remix-run/react";
import { authenticator } from "~/domain/auth/google.server";
import { getWhatsappProvider } from "~/domain/whatsapp/whatsapp-settings.server";
import { WHATSAPP_PROVIDER_LABELS } from "~/domain/whatsapp/whatsapp-provider";
import { cn } from "~/lib/utils";

const tabs = [
  { href: "/admin/whatsapp/envios", label: "Envios e conexão" },
  { href: "/admin/whatsapp/testes", label: "Testar providers" },
  { href: "/admin/whatsapp/contatos", label: "Contatos" },
  { href: "/admin/whatsapp/logs", label: "Logs de webhooks" },
];
export async function loader({ request }: LoaderFunctionArgs) {
  const user = await authenticator.isAuthenticated(request);
  if (!user) throw redirect("/login");
  return json({ provider: await getWhatsappProvider(), canConfigure: Boolean(user.roles?.some(role => role === "admin" || role === "superAdmin")) }, { headers: { "Cache-Control": "no-store" } });
}
export default function WhatsappLayout() {
  const { provider, canConfigure } = useLoaderData<typeof loader>();
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 px-4 pb-8">
      <header className="space-y-4 border-b pt-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold">WhatsApp</h1>
            <p className="text-sm text-muted-foreground">Gerencie a conexão, os envios e os contatos.</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <p className="rounded-full border bg-muted/40 px-3 py-1.5 text-sm" aria-live="polite">Provider ativo: <strong>{WHATSAPP_PROVIDER_LABELS[provider]}</strong></p>
            {canConfigure ? <Link className="text-sm underline underline-offset-4" to="/admin/administracao/settings?context=whatsapp">Configurar provider</Link> : null}
          </div>
        </div>
        <nav aria-label="Integrações do WhatsApp" className="flex gap-4 overflow-x-auto">
          {tabs.map(tab => <NavLink key={tab.href} to={tab.href} className={({ isActive }) => cn("shrink-0 border-b-2 px-1 pb-3 text-sm", isActive ? "border-primary font-semibold text-primary" : "border-transparent text-muted-foreground hover:text-foreground")}>{tab.label}</NavLink>)}
        </nav>
      </header>
      <Outlet />
    </div>
  );
}
