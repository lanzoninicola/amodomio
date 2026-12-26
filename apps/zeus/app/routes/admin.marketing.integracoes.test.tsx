import { expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import {
  createStaticHandler,
  createStaticRouter,
  StaticRouterProvider,
} from "react-router-dom/server";
vi.mock("~/domain/social-publication/social-auth.server", () => ({
  requireSocialAdmin: vi.fn(async () => ({ roles: ["admin"] })),
}));
import IntegrationsLayout, { loader } from "./admin.marketing.integracoes";

it("renderiza todos os canais no layout e o conteúdo selecionado no Outlet", async () => {
  const handler = createStaticHandler([
    {
      path: "/admin/marketing/integracoes",
      loader,
      element: <IntegrationsLayout />,
      children: [
        { path: "instagram", element: <p>Conteúdo da integração Instagram</p> },
      ],
    },
  ]);
  const context = await handler.query(
    new Request("https://example.com/admin/marketing/integracoes/instagram")
  );
  if (context instanceof Response)
    throw new Error("Redirecionamento inesperado");
  const router = createStaticRouter(handler.dataRoutes, context);
  const html = renderToStaticMarkup(
    <StaticRouterProvider router={router} context={context} hydrate={false} />
  );
  expect(html).toContain("Integrações de marketing");
  expect(html).toContain("Conteúdo da integração Instagram");
  for (const channel of [
    "instagram",
    "tiktok",
    "whatsapp",
    "google",
    "youtube",
    "cardapio",
    "facebook-pixel",
  ])
    expect(html).toContain(`href="/admin/marketing/integracoes/${channel}"`);
  expect(html).toMatch(
    /aria-current="page"[^>]*href="\/admin\/marketing\/integracoes\/instagram"/
  );
});
