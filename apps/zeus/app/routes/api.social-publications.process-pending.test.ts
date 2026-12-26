import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  run: vi.fn(),
  denied: vi.fn(),
  limited: vi.fn(),
}));
vi.mock("~/domain/social-publication/social-publisher.server", () => ({
  processPendingSocialPosts: mocks.run,
}));
vi.mock("~/domain/z-api/route-helpers.server", () => ({
  enforceApiKey: mocks.denied,
  enforceRateLimit: mocks.limited,
}));
import { action, loader } from "./api.social-publications.process-pending";
function args(method = "POST") {
  return {
    request: new Request(
      "http://localhost/api/social-publications/process-pending",
      { method }
    ),
    params: {},
    context: {},
  };
}
beforeEach(() => {
  vi.clearAllMocks();
  mocks.denied.mockReturnValue(null);
  mocks.limited.mockReturnValue(null);
});
describe("processador de publicações", () => {
  it("recusa GET e chamadas sem chave antes de acessar os envios", async () => {
    expect(loader(args("GET")).status).toBe(405);
    mocks.denied.mockReturnValue(new Response("unauthorized", { status: 401 }));
    expect((await action(args())).status).toBe(401);
    expect(mocks.run).not.toHaveBeenCalled();
  });
  it("processa a chamada autenticada e não permite cache do resultado", async () => {
    mocks.run.mockResolvedValue({ processed: 1, failed: 0 });
    const response = await action(args());
    expect(await response.json()).toEqual({ processed: 1, failed: 0 });
    expect(response.headers.get("cache-control")).toBe("no-store");
  });
  it("respeita limite de consultas e não expõe erro interno do banco", async () => {
    mocks.limited.mockReturnValueOnce(new Response("limited", { status: 429 }));
    expect((await action(args())).status).toBe(429);
    expect(mocks.run).not.toHaveBeenCalled();
    mocks.run.mockRejectedValue(new Error("secret-database-url"));
    const response = await action(args());
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("secret-database-url");
  });
});
