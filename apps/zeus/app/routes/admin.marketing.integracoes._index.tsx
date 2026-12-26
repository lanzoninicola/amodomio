import { Suspense } from "react";
import { defer, type LoaderFunctionArgs } from "@remix-run/node";
import { Await, Link, useLoaderData } from "@remix-run/react";
import { requireSocialAdmin } from "~/domain/social-publication/social-auth.server";
import { loadPublicationConnections } from "~/domain/social-publication/publication-editor.server";
import { PUBLICATION_CHANNEL_PAGES } from "~/domain/social-publication/channel-integrations.shared";

export async function loader({ request }: LoaderFunctionArgs) {
  await requireSocialAdmin(request);
  return defer(
    { connections: loadPublicationConnections() },
    { headers: { "Cache-Control": "no-store" } }
  );
}
export default function PublicationIntegrations() {
  const { connections } = useLoaderData<typeof loader>();
  return (
    <section className="space-y-5 pb-8">
      <div className="space-y-1">
        <h2 className="text-xl font-semibold">Integrações dos canais</h2>
        <p className="text-sm text-slate-500">
          Abra um canal para inspecionar a conexão e suas configurações.
        </p>
      </div>
      <Suspense fallback={<p role="status">Consultando integrações…</p>}>
        <Await
          resolve={connections}
          errorElement={
            <div role="alert" className="space-y-3 rounded-xl border p-5">
              <p>
                Não foi possível consultar o resumo. Abra a página do canal para
                conferir sua configuração.
              </p>
              <ChannelLinks />
            </div>
          }
        >
          {(data) => (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              <article className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
                <h3 className="font-semibold">Pixel Facebook</h3>
                <p className="text-sm text-slate-500">
                  Pixels, eventos e acompanhamento do site.
                </p>
                <Link
                  to="/admin/marketing/integracoes/facebook-pixel"
                  className="inline-flex min-h-11 items-center text-sm font-medium underline"
                >
                  Inspecionar Pixel Facebook
                </Link>
              </article>
              {PUBLICATION_CHANNEL_PAGES.map((channel) => {
                const ready =
                  channel.id === "tiktok"
                    ? data.tiktok && Boolean(data.creator)
                    : channel.id === "instagram"
                    ? data.instagram
                    : channel.id === "whatsapp"
                    ? data.whatsapp
                    : channel.id === "google"
                    ? data.google && data.googleLocation
                    : channel.id === "youtube"
                    ? data.google && Boolean(data.youtubeChannel)
                    : true;
                return (
                  <article
                    key={channel.id}
                    className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="font-semibold">{channel.title}</h3>
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-medium ${
                          ready
                            ? "bg-emerald-50 text-emerald-800"
                            : "bg-amber-50 text-amber-900"
                        }`}
                      >
                        {channel.id === "cardapio"
                          ? "Canal interno"
                          : ready
                          ? "Disponível"
                          : "Verificar conexão"}
                      </span>
                    </div>
                    <p className="text-sm text-slate-500">
                      {channel.description}
                    </p>
                    {channel.id === "tiktok" && (
                      <p className="text-xs font-semibold">
                        Em uso:{" "}
                        {data.tiktokEnvironment === "sandbox"
                          ? "Sandbox"
                          : "Produção"}
                      </p>
                    )}
                    <Link
                      to={channel.path}
                      className="inline-flex min-h-11 items-center text-sm font-medium underline"
                    >
                      Inspecionar {channel.title}
                    </Link>
                  </article>
                );
              })}
            </div>
          )}
        </Await>
      </Suspense>
    </section>
  );
}
function ChannelLinks() {
  return (
    <div className="flex flex-wrap gap-4">
      {PUBLICATION_CHANNEL_PAGES.map((channel) => (
        <Link
          key={channel.id}
          to={channel.path}
          className="inline-flex min-h-11 items-center underline"
        >
          {channel.title}
        </Link>
      ))}
    </div>
  );
}
