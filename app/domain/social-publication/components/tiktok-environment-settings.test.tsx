import { expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { Outlet } from "@remix-run/react";
import {
  createStaticHandler,
  createStaticRouter,
  StaticRouterProvider,
} from "react-router-dom/server";
import { TikTokEnvironmentSettings } from "./tiktok-environment-settings";

it("renderiza a configuração da sandbox sem cards, com gravação e conexão específicas do ambiente", async () => {
  const handler = createStaticHandler([
    {
      id: "routes/admin.marketing.integracoes.tiktok",
      path: "/admin/marketing/integracoes/tiktok",
      loader: () => ({ activeEnvironment: "production" }),
      element: <Outlet />,
      children: [
        {
          path: "sandbox",
          loader: () => ({
            config: {
              environment: "sandbox",
              clientKey: "sandbox-db-key",
              callbackUrl: "https://example.com/callback",
              appId: "123",
              sandboxId: "456",
              keySource: "Settings",
              callbackSource: "Settings",
              secretName: "TIKTOK_SANDBOX_CLIENT_SECRET",
              secretConfigured: true,
              encryptionConfigured: true,
            },
            account: {
              connected: false,
              nickname: "",
              username: "",
              privacyLevels: [],
              maxDuration: 0,
              error: "",
            },
            connectionNotice: null,
          }),
          element: <TikTokEnvironmentSettings />,
        },
      ],
    },
  ]);
  const context = await handler.query(
    new Request(
      "https://example.com/admin/marketing/integracoes/tiktok/sandbox"
    )
  );
  if (context instanceof Response)
    throw new Error("Redirecionamento inesperado");
  const html = renderToStaticMarkup(
    <StaticRouterProvider
      router={createStaticRouter(handler.dataRoutes, context)}
      context={context}
      hydrate={false}
    />
  );
  expect(html).toContain('name="clientKey"');
  expect(html).toContain('value="sandbox-db-key"');
  expect(html).toContain('name="sandboxId"');
  expect(html).toContain("Salvar configurações");
  expect(html).toContain("Usar Sandbox nas publicações");
  expect(html).toContain("environment=sandbox");
  expect(html).toContain(
    encodeURIComponent("/admin/marketing/integracoes/tiktok/sandbox")
  );
  expect(html).not.toContain("rounded-2xl");
  expect(html).not.toContain('name="clientSecret"');
});
