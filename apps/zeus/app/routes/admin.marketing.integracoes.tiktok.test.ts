import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ admin: vi.fn(), settings: vi.fn() }));
vi.mock("~/domain/social-publication/social-auth.server", () => ({
  requireSocialAdmin: mocks.admin,
}));
vi.mock("~/domain/social-publication/social-settings.server", () => ({
  getSocialSettings: mocks.settings,
}));
vi.mock("~/domain/social-publication/tiktok-integration.server", () => ({
  TIKTOK_ENVIRONMENT_PATHS: {
    production: "/admin/marketing/integracoes/tiktok/producao",
    sandbox: "/admin/marketing/integracoes/tiktok/sandbox",
  },
}));
import { loader } from "./admin.marketing.integracoes.tiktok";
import { loader as indexLoader } from "./admin.marketing.integracoes.tiktok._index";
const args = {
  request: new Request(
    "https://example.com/admin/marketing/integracoes/tiktok?connection=connected"
  ),
  params: {},
  context: {},
};
beforeEach(() => {
  vi.clearAllMocks();
  mocks.admin.mockResolvedValue({ roles: ["admin"] });
  mocks.settings.mockResolvedValue({ tiktokEnvironment: "sandbox" });
});
it("protege o layout antes de consultar configurações", async () => {
  mocks.admin.mockRejectedValueOnce(new Response("Restrito", { status: 403 }));
  await expect(loader(args)).rejects.toMatchObject({ status: 403 });
  expect(mocks.settings).not.toHaveBeenCalled();
});
it.each(["sandbox", "production"])(
  "a raiz abre a subrota ativa %s e preserva o retorno do OAuth",
  async (environment) => {
    mocks.settings.mockResolvedValue({ tiktokEnvironment: environment });
    const response = await indexLoader(args);
    expect(response.headers.get("Location")).toBe(
      `/admin/marketing/integracoes/tiktok/${
        environment === "sandbox" ? "sandbox" : "producao"
      }?connection=connected`
    );
  }
);
