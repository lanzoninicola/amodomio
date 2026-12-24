import { redirect } from "@remix-run/node";

/** Preserve bookmarked URLs, OAuth notices and POST bodies during the route move. */
export function redirectLegacyIntegration(request: Request) {
  const url = new URL(request.url);
  const overview = url.pathname === "/admin/marketing/publicacoes/integracoes";
  const match = url.pathname.match(
    /^\/admin\/marketing\/(instagram|tiktok|whatsapp|google|youtube|cardapio|facebook-pixel)(\/.*)?$/
  );
  if (!overview && !match)
    throw new Response("Integração não encontrada", { status: 404 });
  return redirect(
    `/admin/marketing/integracoes${
      overview ? "" : `/${match![1]}${match![2] || ""}`
    }${url.search}`,
    request.method === "GET" || request.method === "HEAD" ? 302 : 307
  );
}
