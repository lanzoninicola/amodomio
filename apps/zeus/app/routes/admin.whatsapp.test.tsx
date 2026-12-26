import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ auth: vi.fn(), provider: vi.fn() }));
vi.mock("~/domain/auth/google.server", () => ({ authenticator: { isAuthenticated: mocks.auth } }));
vi.mock("~/domain/whatsapp/whatsapp-settings.server", () => ({ getWhatsappProvider: mocks.provider }));
vi.mock("@remix-run/react", () => ({
  useLoaderData: () => ({ provider: "wuzapi", canConfigure: true }),
  Outlet: () => <main>Conteúdo da página filha</main>,
  Link: ({ to, children, ...props }: any) => <a href={to} {...props}>{children}</a>,
  NavLink: ({ to, children, className }: any) => <a href={to} className={className({ isActive: false })}>{children}</a>,
}));
import Layout, { loader } from "./admin.whatsapp";
beforeEach(() => { vi.clearAllMocks(); mocks.auth.mockResolvedValue({ roles: ["admin"] }); mocks.provider.mockResolvedValue("wuzapi"); });
it("loads the configured provider for every child page", async () => {
  const response = await loader({ request: new Request("https://app.test/admin/whatsapp/contatos") } as any);
  expect(await response.json()).toEqual({ provider: "wuzapi", canConfigure: true });
});
it("renders the persistent provider, neutral links and child outlet together", () => {
  const html = renderToStaticMarkup(<Layout />);
  expect(html).toContain("Provider ativo:"); expect(html).toContain("WuzAPI");
  expect(html).toContain("Conteúdo da página filha");
  expect(html).toContain('/admin/whatsapp/contatos'); expect(html).toContain('/admin/whatsapp/testes');
  expect(html).not.toContain('/admin/zapi');
});
it("requires sign-in", async () => {
  mocks.auth.mockResolvedValue(null);
  await expect(loader({ request: new Request("https://app.test/admin/whatsapp") } as any)).rejects.toMatchObject({ status: 302 });
});
