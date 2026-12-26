import { json, type LoaderFunctionArgs } from "@remix-run/node";
import { NavLink, Outlet, useLoaderData } from "@remix-run/react";
import { Badge } from "~/components/ui/badge";
import { requireSocialAdmin } from "~/domain/social-publication/social-auth.server";
import { getSocialSettings } from "~/domain/social-publication/social-settings.server";

export const meta = () => [{ title: "TikTok | Integrações" }];
export async function loader({ request }: LoaderFunctionArgs) {
  await requireSocialAdmin(request);
  const settings = await getSocialSettings();
  return json(
    { activeEnvironment: settings.tiktokEnvironment },
    { headers: { "Cache-Control": "no-store" } }
  );
}
export default function TikTokIntegrationLayout() {
  const { activeEnvironment } = useLoaderData<typeof loader>();
  return (
    <section className="space-y-6">
      <header className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-2xl font-semibold">TikTok</h2>
            <p className="text-sm text-slate-500">
              Configure e conecte cada ambiente separadamente.
            </p>
          </div>
          <Badge>
            Em uso: {activeEnvironment === "sandbox" ? "Sandbox" : "Produção"}
          </Badge>
        </div>
        <nav aria-label="Ambientes do TikTok" className="flex gap-5 border-b">
          {[
            { path: "producao", title: "Produção" },
            { path: "sandbox", title: "Sandbox" },
          ].map((item) => (
            <NavLink
              key={item.path}
              to={item.path}
              className={({ isActive }) =>
                `inline-flex min-h-11 items-center border-b-2 text-sm ${
                  isActive
                    ? "border-black font-semibold"
                    : "border-transparent text-slate-500"
                }`
              }
            >
              {item.title}
            </NavLink>
          ))}
        </nav>
      </header>
      <Outlet />
    </section>
  );
}
