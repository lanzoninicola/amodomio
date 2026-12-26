import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ admin: vi.fn(), connections: vi.fn() }));
vi.mock("~/domain/social-publication/social-auth.server", () => ({
  requireSocialAdmin: mocks.admin,
}));
vi.mock("~/domain/social-publication/publication-editor.server", () => ({
  loadPublicationConnections: mocks.connections,
}));
import { loader } from "./admin.marketing.integracoes._index";
const args = {
  request: new Request("https://example.com/admin/marketing/integracoes"),
  params: {},
  context: {},
};
beforeEach(() => {
  vi.clearAllMocks();
  mocks.admin.mockResolvedValue({});
});
it("protege o índice antes de consultar conexões", async () => {
  mocks.admin.mockRejectedValueOnce(new Response("Restrito", { status: 403 }));
  await expect(loader(args)).rejects.toMatchObject({ status: 403 });
  expect(mocks.connections).not.toHaveBeenCalled();
});
it("carrega o resumo sem bloquear a estrutura da página", async () => {
  mocks.connections.mockReturnValueOnce(new Promise(() => {}));
  const result = await loader(args);
  expect(result.data.connections).toBeInstanceOf(Promise);
  expect(result.init?.headers).toEqual({ "Cache-Control": "no-store" });
});
